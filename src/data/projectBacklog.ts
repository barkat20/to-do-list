import { ProjectBacklogGroup } from '../types';

export const AUDITED_PROJECT_BACKLOG: ProjectBacklogGroup[] = [
  {
    project: 'aymo-website',
    repoUrl: 'https://github.com/barkat20/aymo-website',
    source: 'github',
    tasks: [
      {
        title: 'Connect consultation and waitlist forms to a backend or email service',
        notes:
          'app.js:375-419 — inlineForm and modalForm currently only save inquiries to localStorage (aymo_erp_inquiry) without submitting to an API or email handler.',
        priority: 'high',
        category: 'work',
      },
      {
        title: 'Add automated UI/form validation tests and GitHub Actions CI',
        notes:
          'Static site deployed to GitHub Pages with no automated test suite or .github/workflows checks.',
        priority: 'low',
        category: 'work',
      },
    ],
  },
  {
    project: 'school_apps',
    repoUrl: 'https://github.com/barkat20/school_apps',
    source: 'github',
    tasks: [
      {
        title: 'Resolve TODO for commented fields in fleet vehicle form view',
        notes:
          'school_transport/views/transport_view.xml:26 — unresolved TODO comment inside fleet_vehicle_inhrited_view_form.',
        priority: 'medium',
        category: 'work',
      },
      {
        title: 'Improve school leaving certificate QWeb report formatting',
        notes:
          'school/report/leaving_certificate.xml:3 — unresolved #TODO for improving leaving certificate layout.',
        priority: 'low',
        category: 'work',
      },
      {
        title: 'Remove hardcoded Windows Odoo path and DB name from setup_academic_stages.py',
        notes:
          'setup_academic_stages.py:5-14 hardcodes D:\\odoo18 for\\odoo and school_db; replace with CLI args or env vars.',
        priority: 'medium',
        category: 'work',
      },
      {
        title: 'Add tests and README docs for custom Odoo modules',
        notes:
          'l10n_dz_school, theme_school_aymo, timetable_creator, and timetable_sport_split lack tests/ and module READMEs.',
        priority: 'medium',
        category: 'work',
      },
      {
        title: 'Add root README.md documenting multi-module setup and scripts',
        notes:
          'Repo root lacks a README.md explaining module dependencies and helper scripts (extract.py, setup_academic_stages.py, translate_*.py).',
        priority: 'low',
        category: 'work',
      },
    ],
  },
  {
    project: 'd_social_video',
    repoUrl: 'https://github.com/barkat20/d_social_video',
    source: 'github',
    tasks: [
      {
        title: 'Implement _check_video_attachments validation constraint',
        notes:
          'models/social_post_template.py:30-32 — @api.constrains method is an empty pass stub despite advertising MP4/QuickTime/WebM support.',
        priority: 'high',
        category: 'work',
      },
      {
        title: 'Handle multi-video uploads and non-blocking Instagram status polling',
        notes:
          'models/social_live_post.py only uploads video_ids[0] and blocks the Odoo worker with a 12x5s time.sleep(5) polling loop.',
        priority: 'medium',
        category: 'work',
      },
      {
        title: 'Add automated Odoo tests and a root README.md',
        notes:
          'Repo has no tests/ directory and no root README.md (only static/description/index.html).',
        priority: 'medium',
        category: 'work',
      },
    ],
  },
  {
    project: 'dr-amine-alloun-ophtalmologie',
    repoUrl: 'https://github.com/barkat20/dr-amine-alloun-ophtalmologie',
    source: 'github',
    tasks: [
      {
        title: 'Add automated tests for booking slot locking and admin flows',
        notes:
          'package.json has dev, build, start, and lint:rules, but no unit/integration tests for BookingSection, AdminPortal, or server.js.',
        priority: 'medium',
        category: 'work',
      },
      {
        title: 'Add .env.example and CI workflow for typecheck and Firestore rules lint',
        notes:
          'Repo lacks .env.example and .github/workflows to run npm run build and npm run lint:rules automatically.',
        priority: 'low',
        category: 'work',
      },
    ],
  },
  {
    project: 'madrassati-dz',
    repoUrl: 'https://github.com/barkat20/madrassati-dz',
    source: 'github',
    tasks: [
      {
        title: 'Enforce non-default MADRASSATI_SECRET in production and add .env.example',
        notes:
          'app/auth.py:17 falls back to a hardcoded local secret key if MADRASSATI_SECRET is unset; no .env.example documents config.',
        priority: 'high',
        category: 'work',
      },
      {
        title: 'Add GitHub Actions CI workflow to run pytest suite',
        notes:
          'tests/test_api.py exists, but no .github/workflows configuration runs pytest automatically on push or PR.',
        priority: 'low',
        category: 'work',
      },
    ],
  },
  {
    project: 'AY-MA',
    repoUrl: 'https://github.com/barkat20/AY-MA',
    source: 'github',
    tasks: [
      {
        title: 'Replace placeholder contactEmail and metaVerifyToken in default config',
        notes:
          'config/ayma.json:7,16 still ships placeholder values support@example.com and ayma_verify_token_change_me.',
        priority: 'medium',
        category: 'work',
      },
      {
        title: 'Add GitHub Actions CI workflow to run npm test',
        notes:
          '5 test files exist under test/*.test.js, but there is no .github/workflows CI pipeline.',
        priority: 'low',
        category: 'work',
      },
    ],
  },
];
