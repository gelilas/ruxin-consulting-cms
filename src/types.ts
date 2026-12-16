export type Link = { label: string; href: string }

export type CmsRole = 'ADMIN' | 'EDITOR' | 'HR'
export type ContentLocale = 'en' | 'am' | 'zh'

export type CmsUser = {
  id: string
  email: string
  name: string
  role: CmsRole
}

export type SiteContent = {
  company: {
    name: string
    tagline: string
    email: string
    phone: string
    location: string
    mapEmbedUrl: string
    website: string
    socials: Link[]
  }
  navLinks: Link[]
  hero: {
    eyebrow: string
    headline: string[]
    body: string
    image: string
    video: string
    primaryCta: Link
    secondaryCta: Link
  }
  about: {
    eyebrow: string
    headline: string[]
    body: string
    paragraphs: string[]
    image: string
    visionImage: string
    vision: { title: string; body: string }
    mission: { title: string; body: string }
    valuesImage: string
    values: { title: string; body: string }[]
    stages: string[]
    stats: { value: number; suffix: string; label: string }[]
  }
  services: {
    id: string
    number: string
    name: string
    concept: string[]
    title: string
    description: string
    capabilities: string[]
    image: string
    video: string
  }[]
  clients: { name: string; mark: string; logo?: string }[]
  testimonials: {
    quote: string
    detail: string
    name: string
    role: string
    company: string
    mark: string
    logo: string
  }[]
  whyChoose: {
    eyebrow: string
    headline: string[]
    body: string
    image: string
    items: { title: string; body: string; image: string }[]
  }
  investmentIntelligence: {
    eyebrow: string
    headline: string[]
    body: string
    image: string
    imageAlt: string
    ctaLabel: string
    ctaHref: string
    frameworkLabel: string
    frameworkBody: string
    lenses: { label: string; body: string }[]
  }
  team: { name: string; role: string; bio: string; image: string; linkedin: string }[]
  careers: {
    headline: string
    body: string
    benefits: string[]
    jobs: {
      id: string
      title: string
      department: string
      location: string
      type: string
      summary: string
      description: string
      responsibilities: string[]
      requirements: string[]
    }[]
  }
  events: {
    eyebrow: string
    headline: string[]
    body: string
    items: {
      id: string
      title: string
      date: string
      endDate: string
      time: string
      location: string
      category: string
      summary: string
      description: string
      image: string
      video: string
      registerUrl: string
      registerLabel: string
    }[]
  }
  insightCategories: string[]
  insights: {
    id: string
    category: string
    date: string
    title: string
    description: string
    image: string
    readTime: string
  }[]
  assistant: { welcome: string; suggestions: string[] }
}

export type AnalyticsBucket = { label: string; count: number }

export type AnalyticsSummary = {
  range: { from: string; to: string }
  totals: {
    visitors: number
    visits: number
    pageViews: number
    averageEngagementSeconds: number | null
    contactActions: number
    contactFormStarts: number
    contactFormSubmissions: number
  }
  locations: AnalyticsBucket[]
  cities: AnalyticsBucket[]
  sections: AnalyticsBucket[]
  services: { label: string; views: number; interactions: number }[]
  sources: AnalyticsBucket[]
  devices: AnalyticsBucket[]
  actions: AnalyticsBucket[]
  dailyPageViews: AnalyticsBucket[]
  topPaths: AnalyticsBucket[]
}

export const sections = [
  ['company', 'Company'],
  ['navigation', 'Navigation'],
  ['hero', 'Hero'],
  ['about', 'About'],
  ['services', 'Services'],
  ['why', 'Why us'],
  ['investment', 'Investment intelligence'],
  ['analytics', 'Analytics'],
  ['clients', 'Clients'],
  ['testimonials', 'Testimonials'],
  ['team', 'Team'],
  ['careers', 'Careers'],
  ['events', 'Events'],
  ['messages', 'Messages'],
  ['applications', 'Applications'],
  ['messages', 'Messages'],
  ['recruitment', 'Recruitment settings'],
  ['insights', 'Insights'],
  // ['assistant', 'Assistant (paused)'], // Chatbot CMS controls paused.
] as const

export type SectionId = (typeof sections)[number][0]

export const APPLICATION_STATUSES = ['NEW', 'REVIEWING', 'SHORTLISTED', 'REJECTED', 'HIRED'] as const
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

export type JobApplication = {
  id: string
  jobId: string
  jobTitle: string
  fullName: string
  email: string
  phone: string
  coverLetter: string
  resumeUrl: string | null
  resumeName: string | null
  linkedin: string | null
  portfolio: string | null
  status: ApplicationStatus
  notes: string | null
  notifiedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ApplicationsResponse = {
  applications: JobApplication[]
  total: number
  counts: Partial<Record<ApplicationStatus, number>>
}

export type RecruitmentSettings = {
  ceoEmail: string
  ccEmails: string[]
  notifyOnApplication: boolean
  attachResume: boolean
}

export type RecruitmentSettingsResponse = {
  settings: RecruitmentSettings
  smtpConfigured: boolean
}

export const CONTACT_STATUSES = ['NEW', 'READ', 'REPLIED', 'ARCHIVED'] as const
export type ContactStatus = (typeof CONTACT_STATUSES)[number]

export type ContactReply = {
  id: string
  subject: string
  body: string
  sentBy: string
  createdAt: string
}

export type ContactMessage = {
  id: string
  name: string
  email: string
  phone: string | null
  company: string | null
  service: string | null
  message: string
  status: ContactStatus
  notes: string | null
  notifiedAt: string | null
  createdAt: string
  updatedAt: string
  replies: ContactReply[]
}

export type ContactMessagesResponse = {
  messages: ContactMessage[]
  total: number
  counts: Partial<Record<ContactStatus, number>>
}
