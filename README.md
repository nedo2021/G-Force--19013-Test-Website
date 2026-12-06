G-FORCE #19013 · Official Website
FTC Team 19013 · Mumbai, India

This is the official team website for G-FORCE #19013, a FIRST Tech Challenge team from Mumbai.
This repository / build is currently a test run of the production site.

Live test site: https://nedo2021.github.io/G-Force--19013-Test-Website/

Overview
A single-page, fully client-side website showcasing:

Team identity and mission
Competition history & achievements
Current and past robots (Orbitron, Cheetah) with interactive CAD views
Season highlights (DECODE 2025–26 and BIOBUZZ 2026–27)
Event results & match links
Video gallery
BIOBUZZ Scorer (full match scorer built by the team)
Design language

Dark theme (#0b0b0b) with high-contrast lime accent (#d4ff1a)
Typography: Anton, Orbitron, Space Grotesk
Heavy use of CSS-only interactions, sticky nav, and progressive enhancement
Fully responsive (mobile-first with a hamburger menu under 900 px)
BIOBUZZ Scorer
The site includes a full BIOBUZZ match scorer made by G-FORCE 19013, free for every FTC team.

Location
Place	URL / Path
On the main site	#scorer hash route → section #scorer
Full-screen page	scorer.html (opened in new tab)
Live demo	https://nedo2021.github.io/G-Force--19013-Test-Website/#scorer
Standalone scorer	https://nedo2021.github.io/G-Force--19013-Test-Website/scorer.html
How it is embedded in index.html
<section id="scorer">
  <h2 class="d">BIOBUZZ <em>Scorer</em></h2>
  <div class="sbar">
    <!-- description + “Open full screen ↗” link to scorer.html -->
  </div>
  <iframe src="scorer.html" title="BIOBUZZ Scorer" loading="lazy"></iframe>
</section>
When the URL hash is #scorer, the body gets the class ps and the CSS hides everything except the scorer section:

#scorer { display: none; ... }
body.ps > header.hero,
body.ps > .mq,
body.ps > section:not(#scorer) { display: none; }
body.ps #scorer { display: block; }
What the Scorer does
Scores a full BIOBUZZ match (Auto + TeleOp)
Supports Red / Blue alliances and Robot 1 / Robot 2 / Both
Tracks:
Leave perimeter wall
Park in loading zone
Hive tips
Pollen / Nectar in cells, flowers & garden
Fouls
Ranking points (Win, Swarm, Pollinator 1 & 2)
Live sync between two scorers
Light / dark mode toggle
Disclaimer: estimate only — not an official score (does not include referee decisions)
Tech Stack
Layer	Details
Markup	index.html + separate scorer.html
Styling	Vanilla CSS (custom properties, grid, flex)
Interactivity	Vanilla JavaScript (no frameworks)
Fonts	Google Fonts (Anton, Orbitron, Space Grotesk)
Media	Inline base64 images + YouTube embeds
Hosting	Static (any CDN / GitHub Pages / Netlify)
No build step is required. Open the HTML files in a browser or serve the folder.

Features
Hero – Interactive “G-FORCE” reveal with cursor-following mask
Robots section – Toggle between Orbitron and Cheetah
Interactive 2-view CAD (zoom, pan, auto-rotate)
Specs, mechanisms, design decisions, and key facts
Events – Filterable list + direct links to FTC Scout / FIRST Event pages
Videos – Season-filtered gallery of competition & robot media
BIOBUZZ Scorer – Embedded iframe + full-screen page (#scorer / scorer.html)
Hash routing – #orbitron, #cheetah, #scorer, and section anchors
Accessibility – Focus-visible styles, ARIA attributes, reduced-motion support
Getting Started
# Serve the folder (needed for the iframe to load scorer.html correctly)
npx serve .
# or
python -m http.server 8000
Then open:

Main site → http://localhost:8000/
Scorer section → http://localhost:8000/#scorer
Full-screen scorer → http://localhost:8000/scorer.html
Project Structure
.
├── index.html          # Main website (includes #scorer section + iframe)
├── scorer.html         # Standalone BIOBUZZ Scorer page
└── README.md           # This file
Note: The file you provided contains the full index.html. The live test site also has a separate scorer.html that the iframe points to.

Deployment
Upload both index.html and scorer.html (same folder).
Recommended platforms:
GitHub Pages
Netlify / Vercel
Cloudflare Pages
Custom domain + HTTPS recommended for the official team site.

Team
G-FORCE #19013
FIRST Tech Challenge · Mumbai, India

Instagram: @gforce_19013
Live test site: nedo2021.github.io/G-Force--19013-Test-Website
Portfolio source: FIRST Championship engineering portfolio (DECODE 2025–26)
Notes (Test Run)
This build is a test / preview of the official website.
Content, images, and links may still be updated before the final public release.

License
© G-FORCE #19013. All rights reserved.
Team branding, robot designs, portfolio content, and the BIOBUZZ Scorer belong to the team and FIRST.
