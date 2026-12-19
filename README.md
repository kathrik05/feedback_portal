# Kalvium

A student and mentor assignment workspace for managing classes, submissions, and inline deliverable reviews.

**Live Demo:** [https://feedbackportal-taupe.vercel.app](https://feedbackportal-taupe.vercel.app)

## Features

- **Classes & Enrollment:** Mentors create classes with shareable join codes and invite links; students join using either a code or invite link.
- **Assignments & Briefs:** Multi-step assignment builder with instructions, reference attachments, task descriptions, expected deliverable formats, due dates, and evaluation criteria.
- **Multi-Format Submissions:** Students submit PDFs, images (`.jpg`, `.png`, `.webp`), videos, code snippets, GitHub repositories, or live links with automatic version history on re-uploads.
- **Inline Review Viewers:**
  - **PDF & Image Snipping:** Drag-to-snip region annotations with cropped previews, zoom controls, and side-by-side version comparison.
  - **Code Review:** Syntax-highlighted viewer with `Select Lines` batch selection, optional suggested fixes, and version diffs.
  - **GitHub Explorer:** Browse public repository folders and files inline with file filtering and line-level review pinning.
  - **Live Link Review:** Desktop, tablet, and mobile viewport preview with screenshot capture/paste and region pinning.
- **Revisions & Collaboration:** `Must Fix`, `Should Fix`, and `Optional` revision priorities, reusable quick snippets, `@mention` chat threads, notifications, deadlines calendar, and Light/Dark mode.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS
- **PDF Rendering & Icons:** `pdfjs-dist`, `lucide-react`
- **Linting:** Oxlint

## Running Locally

```bash
npm install
npm run dev
```

Other scripts:

```bash
npm run lint   # Run Oxlint
npm run build  # Type-check and build for production
```

## Deployment

Connected to Vercel and hosted live at [https://feedbackportal-taupe.vercel.app](https://feedbackportal-taupe.vercel.app).
