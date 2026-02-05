// =============================================================================
// BLOG PAGE - Blog posts and articles
// =============================================================================

import { Link } from 'react-router-dom'
import { Header } from '@/components/header'

// =============================================================================
// BLOG DATA
// =============================================================================

const POSTS = [
  {
    id: '1',
    title: 'Introducing Plane: AI-Powered Planning for Everyone',
    excerpt: 'We\'re excited to announce the launch of Plane, a new way to create detailed project plans in minutes using AI.',
    date: 'Feb 1, 2025',
    category: 'Announcement',
    readTime: '3 min read',
  },
  {
    id: '2',
    title: 'How to Plan a Product Launch in 10 Minutes',
    excerpt: 'Learn how to use Plane to create a comprehensive product launch plan, from pre-launch prep to post-launch analysis.',
    date: 'Jan 28, 2025',
    category: 'Tutorial',
    readTime: '5 min read',
  },
  {
    id: '3',
    title: 'The Art of Breaking Down Big Goals',
    excerpt: 'Why decomposing large goals into smaller tasks is crucial for success, and how AI can help you do it better.',
    date: 'Jan 20, 2025',
    category: 'Insights',
    readTime: '4 min read',
  },
  {
    id: '4',
    title: 'Templates: Your Starting Point for Great Plans',
    excerpt: 'Explore our library of templates and learn how to customize them for your specific needs.',
    date: 'Jan 15, 2025',
    category: 'Product',
    readTime: '3 min read',
  },
  {
    id: '5',
    title: 'Planning for Startups: From Idea to MVP',
    excerpt: 'A guide for founders on how to plan your startup journey, validate ideas, and ship your first product.',
    date: 'Jan 10, 2025',
    category: 'Guide',
    readTime: '7 min read',
  },
  {
    id: '6',
    title: 'Why Traditional Project Management Fails',
    excerpt: 'The problems with Gantt charts and waterfall planning, and how AI-assisted planning offers a better way.',
    date: 'Jan 5, 2025',
    category: 'Insights',
    readTime: '5 min read',
  },
]

// =============================================================================
// COMPONENT
// =============================================================================

export function BlogPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-16">
        <div className="max-w-4xl mx-auto">
          {/* Header */}
          <div className="text-center mb-12">
            <h1 className="text-3xl font-semibold mb-3">Blog</h1>
            <p className="text-muted-foreground">
              Insights, tutorials, and updates from the Plane team.
            </p>
          </div>

          {/* Posts Grid */}
          <div className="grid gap-8">
            {POSTS.map((post) => (
              <article
                key={post.id}
                className="group p-6 bg-card border border-border rounded-lg hover:border-border-hover transition-colors"
              >
                <div className="flex items-center gap-3 text-xs text-muted-foreground mb-3">
                  <span className="px-2 py-0.5 bg-muted rounded">{post.category}</span>
                  <span>{post.date}</span>
                  <span>{post.readTime}</span>
                </div>
                <h2 className="text-xl font-semibold mb-2 group-hover:text-primary transition-colors">
                  <Link to={`/blog/${post.id}`}>{post.title}</Link>
                </h2>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {post.excerpt}
                </p>
                <Link
                  to={`/blog/${post.id}`}
                  className="inline-block mt-4 text-sm text-primary hover:underline"
                >
                  Read more
                </Link>
              </article>
            ))}
          </div>

          {/* Newsletter CTA */}
          <div className="mt-16 p-8 bg-muted/50 rounded-lg text-center">
            <h3 className="font-semibold mb-2">Stay in the loop</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Get the latest posts and product updates delivered to your inbox.
            </p>
            <Link
              to="/login"
              className="inline-flex items-center justify-center px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-medium hover:bg-primary/90 transition-colors"
            >
              Subscribe
            </Link>
          </div>
        </div>
      </main>
    </div>
  )
}
