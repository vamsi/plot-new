// =============================================================================
// BLOG PAGE - Renders posts from /content/blog/*.md
// =============================================================================

import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Components } from 'react-markdown'
import { Header } from '@/components/header'
import { BLOG_POSTS, type BlogPost } from '@/content/blog'
import { ChevronLeft } from 'lucide-react'

// =============================================================================
// PROSE COMPONENTS (article-optimized)
// =============================================================================

const proseComponents: Components = {
  h3: ({ children }) => (
    <h3 className="text-lg font-semibold text-foreground mt-8 mb-3">{children}</h3>
  ),
  p: ({ children }) => (
    <p className="text-[0.9375rem] leading-[1.75] text-muted-foreground mb-5">{children}</p>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-6 text-[0.9375rem] leading-[1.75] text-muted-foreground mb-5 space-y-1">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-6 text-[0.9375rem] leading-[1.75] text-muted-foreground mb-5 space-y-1">{children}</ol>
  ),
  li: ({ children }) => <li>{children}</li>,
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 border-border pl-4 my-5 text-muted-foreground/80 italic">
      {children}
    </blockquote>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline hover:no-underline">
      {children}
    </a>
  ),
  hr: () => <hr className="border-border my-8" />,
}

// =============================================================================
// ARTICLE VIEW
// =============================================================================

function ArticleView({ post, onBack }: { post: BlogPost; onBack: () => void }) {
  return (
    <div className="max-w-2xl mx-auto">
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors mb-8"
      >
        <ChevronLeft className="w-4 h-4" />
        Back to blog
      </button>

      <div className="flex items-center gap-3 text-xs text-muted-foreground mb-4">
        <span className="px-2 py-0.5 bg-muted rounded">{post.category}</span>
        <span>{post.date}</span>
        <span>{post.readTime}</span>
      </div>

      <h1 className="text-3xl font-semibold tracking-tight mb-8 text-foreground">
        {post.title}
      </h1>

      <ReactMarkdown remarkPlugins={[remarkGfm]} components={proseComponents}>
        {post.content}
      </ReactMarkdown>
    </div>
  )
}

// =============================================================================
// COMPONENT
// =============================================================================

export function BlogPage() {
  const [activeSlug, setActiveSlug] = useState<string | null>(null)

  const selectedPost = activeSlug
    ? BLOG_POSTS.find((p) => p.slug === activeSlug)
    : null

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-16">
        {selectedPost ? (
          <ArticleView
            post={selectedPost}
            onBack={() => setActiveSlug(null)}
          />
        ) : (
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-12">
              <h1 className="text-3xl font-semibold mb-3">Blog</h1>
              <p className="text-muted-foreground">
                Thinking about planning, goals, and getting things done.
              </p>
            </div>

            <div className="grid gap-6">
              {BLOG_POSTS.map((post) => (
                <article
                  key={post.slug}
                  className="group cursor-pointer p-6 bg-card border border-border rounded-lg hover:border-border-hover transition-colors"
                  onClick={() => setActiveSlug(post.slug)}
                >
                  <div className="flex items-center gap-3 text-xs text-muted-foreground mb-3">
                    <span className="px-2 py-0.5 bg-muted rounded">
                      {post.category}
                    </span>
                    <span>{post.date}</span>
                    <span>{post.readTime}</span>
                  </div>
                  <h2 className="text-lg font-semibold mb-2 group-hover:text-primary transition-colors">
                    {post.title}
                  </h2>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {post.excerpt}
                  </p>
                  <span className="inline-block mt-4 text-sm text-primary group-hover:underline">
                    Read more
                  </span>
                </article>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
