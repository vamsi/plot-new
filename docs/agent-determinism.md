# Making AI Agents Less Fuzzy: Determinism & Accuracy Guide

> Internal reference for the Plot engineering team. Covers two core problems:
> fuzzy string matching for entity resolution, and making LLM outputs
> more deterministic (exact counts, exact modifications).

---

## Table of Contents

1. [Fuzzy Matching: SkillTargetResolver](#1-fuzzy-matching-skilltargetresolver)
2. [LLM Determinism: The "I Said 7, Why Did I Get 6?" Problem](#2-llm-determinism)
3. [Anthropic-Specific Recommendations](#3-anthropic-specific-recommendations)
4. [Production Architecture](#4-production-architecture)
5. [Sources](#5-sources)

---

## 1. Fuzzy Matching: SkillTargetResolver

### Problem

When a user types "Break down the design task" in chat, we need to resolve
"design task" against a list of 10-50 actual task titles (e.g.
"Design System Implementation", "Redesign Landing Page"). Users type casually
— typos, fragments, reordered words.

### Why We Chose rapidfuzz Over difflib.SequenceMatcher

We initially implemented with Python's stdlib `difflib.SequenceMatcher`.
It has **documented failure modes** that make it unreliable for production:

#### difflib Failure Modes

**1. Partial fragments score lower than wrong matches:**
```python
SequenceMatcher(None, "design", "Design System Implementation").ratio()  # ~0.40
SequenceMatcher(None, "design", "Redesign Landing Page").ratio()         # ~0.55
# Wrong match wins!
```

**2. The autojunk cliff (CPython bug #76070, closed "Won't Fix"):**
For strings >200 characters, SequenceMatcher silently marks common characters
as "junk" and produces completely wrong scores. Scores can drop from 0.99 to
0.00 at exactly 200 characters.

**3. No token/word awareness:**
```python
SequenceMatcher(None, "YANKEES", "NEW YORK YANKEES").ratio()     # ~0.60
SequenceMatcher(None, "NEW YORK METS", "NEW YORK YANKEES").ratio()  # ~0.75
# "YANKEES" scores LOWER against "NEW YORK YANKEES" than "NEW YORK METS" does
```

**4. Typos barely pass:**
```python
SequenceMatcher(None, "mrketing plan", "Marketing Plan Document").ratio()  # ~0.62
# Barely above any reasonable threshold
```

#### rapidfuzz WRatio: How It Works

`rapidfuzz` is a C++-backed library (MIT license, actively maintained) that
runs a battery of comparisons and returns the best weighted score:

1. `fuzz.ratio` — simple character similarity
2. `fuzz.partial_ratio` — sliding window for substring matches (if one string
   is >1.5x longer, scaled by 0.9)
3. `fuzz.token_sort_ratio` — sort tokens alphabetically then compare (scaled 0.95)
4. `fuzz.token_set_ratio` — set intersection of tokens then compare (scaled 0.95)
5. Returns the **maximum weighted score**

This handles: typos, partial input, word reordering, and extra words.

#### Side-by-Side Comparison

| User Input | Expected Match | SequenceMatcher | rapidfuzz WRatio |
|---|---|---|---|
| "design system" | Design System Implementation | ~0.50 | **76.2** |
| "vendor spreadsheet" | Vendor Comparison Spreadsheet | ~0.55 | **78.2** |
| "mrketing plan" (typo) | Marketing Plan Document | ~0.62 | **76.2** |
| "Q1 roadmap" | Q1 Product Launch Roadmap | ~0.40 | **85.5** |
| "totally unrelated xyz" | (should reject) | ~0.30 | **Rejected** (below 65) |

#### Performance

For 10-50 titles (our use case), both are sub-millisecond. rapidfuzz is 2.5x
faster due to C++ backend, but the speed difference is irrelevant at this scale.
What matters is **accuracy**, where rapidfuzz wins decisively.

#### Deployment

- **Pre-built wheels** for Linux x86_64/ARM64, macOS, Windows — `pip install`
  downloads a binary, no compilation needed
- Our Dockerfile already has `gcc` as a fallback, but it's never needed
- Added to `requirements.txt`: `rapidfuzz>=3.6.0`
- MIT license (no GPL concerns like fuzzywuzzy)
- Works on Railway, Render, Fly.io, AWS Lambda — anywhere Python runs

#### Our Implementation

```python
# backend/app/ai/agents.py

from rapidfuzz import fuzz, process

class SkillTargetResolver:
    CONFIDENCE_THRESHOLD = 65.0  # rapidfuzz scores 0-100

    @classmethod
    def resolve_task(cls, hint, tasks):
        titles = [t.title for t in tasks]
        result = process.extractOne(
            hint, titles,
            scorer=fuzz.WRatio,
            score_cutoff=cls.CONFIDENCE_THRESHOLD,
        )
        if result is None:
            return None  # triggers clarification flow in chat
        matched_title, score, idx = result
        return (tasks[idx], score / 100.0)
```

If no match passes the threshold, the chat handler returns a **clarification
card** with the top task/artifact titles as clickable options — so the user
can always resolve manually.

---

## 2. LLM Determinism

### Why LLMs Can't Count

LLMs generate text **one token at a time**. There is no internal counter.
When generating the 6th list item, the model predicts "should the next token
be a comma (more items) or a closing bracket (done)?" By item 5-6, the
probability of "done" can spike based on training patterns.

Even `temperature=0` doesn't fix this. Temperature controls randomness of
token *selection*, but the model's *learned probability* of "this list should
end now" is baked into the weights.

Additionally, `temperature=0` is **not perfectly deterministic** because:
- GPU floating-point non-determinism (different batch sizes = different rounding)
- Infrastructure heterogeneity (A100 vs H100 compute slightly differently)
- Dynamic batching (different request batches change numerical results)

Expect **near-determinism** (~95-99% identical outputs), not perfect determinism.

### The Layered Defense (Ranked by Reliability)

#### Tier 1: Move Counting to Deterministic Code (100% Reliable)

Instead of asking the LLM for 7 items in one shot, use a Python loop:

```python
tasks = []
for i in range(7):
    task = await generate_single_task(
        context=plot_description,
        existing_tasks=tasks,
        task_number=f"{i+1} of 7",
    )
    tasks.append(task)
# Python guarantees exactly 7
```

**Pro:** 100% reliable count.
**Con:** 7 LLM calls instead of 1 (slower, more expensive).

Best for: Critical count-sensitive operations where accuracy > speed.

#### Tier 2: Structured Output with Schema Constraints

Use `minItems`/`maxItems` in JSON Schema with constrained decoding:

```python
response = client.messages.create(
    model="claude-sonnet-4-5-20250514",
    output_config={
        "format": {
            "type": "json_schema",
            "schema": {
                "type": "object",
                "properties": {
                    "tasks": {
                        "type": "array",
                        "minItems": 7,
                        "maxItems": 7,
                        "items": {"$ref": "#/$defs/Task"},
                    }
                },
                "required": ["tasks"],
            },
        }
    },
    messages=[...],
)
```

The model **physically cannot** emit a closing bracket until 7 items are
generated, and cannot emit a comma after the 7th.

**Pro:** Single LLM call, enforced at decode time.
**Con:** `minItems`/`maxItems` support varies by provider.

#### Tier 3: Validate + Retry with Error Feedback (Instructor Pattern)

```python
from pydantic import BaseModel, field_validator

class TaskPlan(BaseModel):
    tasks: list[Task]

    @field_validator("tasks")
    @classmethod
    def check_count(cls, v):
        if len(v) != 7:
            raise ValueError(f"Expected 7 tasks, got {len(v)}")
        return v

# If validation fails, the error is appended to the conversation:
# "Your output was invalid: Expected 7 tasks, got 6. Generate exactly 7."
# Self-corrects ~95% of the time on retry
```

**Pro:** Self-correcting — model sees its own error.
**Con:** Up to 4x tokens/cost (max_retries=3).

#### Tier 4: Post-Processing Trim/Pad (Pragmatic Fallback)

```python
tasks = llm_result["tasks"]
if len(tasks) > target:
    tasks = tasks[:target]  # trim excess — always safe
elif len(tasks) < target:
    more = await generate_tasks(count=target - len(tasks), existing=tasks)
    tasks.extend(more[:target - len(tasks)])
```

**Pro:** Always returns correct count.
**Con:** Trimming may discard good content; padding requires extra LLM call.

#### Tier 5: Prompt Engineering Alone (Least Reliable, 85-95%)

```
Generate EXACTLY 7 tasks. Number each "Task 1 of 7", "Task 2 of 7", etc.
Before responding, COUNT your tasks and verify you have exactly 7.
```

Self-counting helps but still fails 5-15% of the time.

### For Exact Modifications ("Change That Exact Thing")

1. **Reference by ID, not description.** When the LLM says "modify task X",
   look up the task programmatically — don't ask the LLM to reproduce it.

2. **Use tool calls** so modifications are structured actions:
   `update_task(id="abc", field="priority", value="high")`
   — not free-text.

3. **Validate every field** — if the LLM says status="in_progerss" (typo),
   your enum validation catches it.

---

## 3. Anthropic-Specific Recommendations

From Anthropic's engineering blogs and documentation:

### Structured Outputs (Constrained Decoding)

> "Rather than prompting Claude to 'please return valid JSON,' structured
> outputs compile your JSON schema into a grammar and actively restrict token
> generation during inference."

The model literally cannot produce tokens that violate your schema. This is
Anthropic's recommended replacement for the old prefill technique.

Available on Claude Opus 4.6, Sonnet 4.6, Sonnet 4.5, Opus 4.5, Haiku 4.5.

### The "think" Tool

A tool definition that enables Claude to pause mid-response and reason:
```json
{
  "name": "think",
  "description": "Append thoughts to a log without obtaining new information",
  "input_schema": {
    "type": "object",
    "properties": {
      "thought": { "type": "string" }
    },
    "required": ["thought"]
  }
}
```

Improved accuracy by **54%** in complex domains (tau-bench). For counting,
the model can use `think` to count items before deciding to continue or stop.

### Few-Shot Examples

> "Examples are one of the most reliable ways to steer Claude's output
> format, tone, and structure."

Show 2-3 examples where the requested count matches the output exactly.
The model learns the pattern: "when asked for N, produce exactly N items."

### Self-Correction Chain

Generate a draft -> Have Claude review it against criteria -> Have Claude
refine. Each step is a separate API call. This is Claude 4.6's recommended
pattern for high-accuracy tasks.

### Tool Use Examples

Providing 1-5 concrete tool call examples improved accuracy from **72% to 90%**
on complex parameter handling.

### Writing Tools for Agents (the "poka-yoke" principle)

> "Redesign arguments to make mistakes harder."

Example from SWE-bench: requiring absolute filepaths instead of relative paths
eliminated an entire category of model errors.

---

## 4. Production Architecture

### For Count-Sensitive Tasks

```
User: "Add 7 tasks to the Design phase"
  |
  v
[Prompt with explicit count + few-shot examples + numbered format]
  |
  v
[LLM call with structured output (minItems/maxItems)]
  |
  v
[Post-validation: len(tasks) == 7?]
  |
  +-- YES -> Done
  |
  +-- NO -> [Deterministic correction]
            +-- Too many -> Trim to 7
            +-- Too few  -> Generate deficit (targeted LLM call)
                            +-- Still wrong? -> Trim/pad and return
```

### For Entity Resolution (Chat Skill Delegation)

```
User: "Break down the design task"
  |
  v
[PlotIntentRouter classifies -> RESEARCH, target_hint="design"]
  |
  v
[SkillTargetResolver.resolve_task("design", tasks)]
  |
  +-- Match found (score >= 65) -> Call ResearchAgent on that task
  |
  +-- No match -> Return clarification card with top task titles
```

### Key Principle

> **Never trust the LLM to count correctly. Always verify in code.
> Always have a deterministic fallback.**

---

## 5. Sources

### Anthropic (Official)

- [Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — foundational patterns guide
- [Structured Outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) — constrained decoding docs
- [Advanced Tool Use](https://www.anthropic.com/engineering/advanced-tool-use) — tool examples: 72% to 90% accuracy
- [The "think" tool](https://www.anthropic.com/engineering/claude-think-tool) — 54% improvement in complex reasoning
- [Claude 4.6 Prompting Best Practices](https://platform.claude.com/docs/en/docs/build-with-claude/prompt-engineering/claude-4-best-practices) — few-shot, self-correction
- [Effective Context Engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) — context as finite resource
- [Writing Tools for Agents](https://www.anthropic.com/engineering/writing-tools-for-agents) — poka-yoke principle
- [Building Agents with the Claude Agent SDK](https://claude.com/blog/building-agents-with-the-claude-agent-sdk) — feedback loop model

### Fuzzy Matching

- [RapidFuzz GitHub](https://github.com/rapidfuzz/RapidFuzz) — MIT license, C++ backend
- [CPython issue #76070](https://github.com/python/cpython/issues/76070) — SequenceMatcher autojunk bug
- [CPython issue #69578](https://github.com/python/cpython/issues/69578) — SequenceMatcher incorrect ratios
- [FuzzyWuzzy: Fuzzy String Matching in Python](https://chairnerd.seatgeek.com/fuzzywuzzy-fuzzy-string-matching-in-python/) — SeatGeek's original analysis
- [Comparative Analysis of Python Text Matching Libraries (2024)](https://ijeedu.com/index.php/ijeedu/article/view/188) — 50,000 test case benchmark

### LLM Determinism

- [Why Deterministic Output from LLMs is Nearly Impossible](https://unstract.com/blog/understanding-why-deterministic-output-from-llms-is-nearly-impossible/)
- [Taming the Dice Roll: Building Deterministic LLM Systems](https://puneet.io/taming-the-dice-roll-building-deterministic-llm-systems/)
- [Instructor: Retry Logic with Tenacity](https://python.useinstructor.com/concepts/retrying/)
- [Pydantic: Minimizing LLM Hallucinations with Validators](https://pydantic.dev/articles/llm-validation)
- [Constrained Decoding for Structured LLM Output](https://mbrenndoerfer.com/writing/constrained-decoding-structured-llm-output)
