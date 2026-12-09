# G-FORCE #19013

We're G-Force, a *FIRST*® Tech Challenge team from Mumbai. This repo is our website, and it also holds the FTC simulator we built so anyone can practise driving on a real-size field from their browser.

**Website:** https://nedo2021.github.io/G-Force--19013-Test-Website/
**Simulator:** https://nedo2021.github.io/G-Force--19013-Test-Website/simulator/
**Instagram:** [@gforce_19013](https://www.instagram.com/gforce_19013/) · **YouTube:** [@ftcgforce19013](https://www.youtube.com/@ftcgforce19013) · **FTC Scout:** [Team 19013](https://ftcscout.org/teams/19013)

---

## Who we are

We started in 2017 as a *FIRST* LEGO League team and moved up to FTC in 2020. Fifteen of us design, build, code and drive a new robot every season, and we fund ourselves with help from our sponsors.

**Captain:** Yash · **Vice Captain:** Rithvik
**Team:** Neev, Kiyara, Arnav N, Arnav S, Medhansh, Arhaan G, Arhaan S, Eva, Vihaan, Manav, Yashica, Krisha, Krishang

### Recent seasons

| Season | Game | What happened |
|---|---|---|
| 2026–27 | BIOBUZZ | In progress. Mumbai Regional and the Pune National Championship are up next. |
| 2025–26 | DECODE | 1st Inspire Award at the C. V. Raman West India Regional and at the India Championship. Finalist Alliance Captain and 2nd Reach Award at the FIRST Championship in Houston (Jackson Division). |
| 2024–25 | INTO THE DEEP | 1st Think Award at the Kazakhstan Central Asia Championship, 2nd Inspire Award at the India Championship. |
| 2023–24 | CENTERSTAGE | India Championship winners (6–0 in quals, 4–0 in playoffs), Compass Award, 3rd Connect Award. Finalist Alliance, Judges' Choice and Promote Awards at APOC. |
| 2022–23 | POWERPLAY | 3rd Inspire and 2nd Motivate at the India Championship, Judges' Choice at AU APOC. |

Full results for every event are linked from the site's Awards and Calendar pages.

---

## The website

One page, no frameworks, no build step. Open `index.html` and that's the whole site. GitHub Pages serves it as-is.

What's in it:

- **Know G-Force:** about us, the awards "trophy room", a season-by-season calendar with links to each event, the team (click a name to open that person's page) and our mentors.
- **Meet the Bots:** Orbitron and Cheetah, our two DECODE robots. Spin the CAD, read the engineering breakdown, see the specs.
- **Artifacts:**
  - **Scorer:** a BIOBUZZ match calculator for any team. It's an estimate, not an official score.
  - **Game:** an info page for the simulator, with a Play button.
- **Videos:** every upload from our YouTube channel, the Houston livestreams, and filters by season and type, plus search.
- **About FIRST:** what FIRST, FTC and the CANOPY season are, and how this year's game scores.
- **Community:** our outreach, sponsors, people we've met and our research papers.
- **Contact:** email, Instagram, our address and a message form that opens your email app.

`scorer.html` is the scorer on its own page, so it can be opened full screen.

---

## The simulator

It's in [`simulator/`](simulator/). It's a 3D FTC practice tool that runs in the browser, written in plain HTML, CSS and JavaScript with Three.js. Nothing to install, and nothing gets uploaded anywhere.

You can:

- **Drive** a robot on the CENTERSTAGE, INTO THE DEEP, DECODE and BIOBUZZ fields, using a keyboard, touchscreen or game controller (Xbox, PlayStation or generic).
- **Draw a path** on the field and watch the robot follow it, the same way you'd plan an auto.
- **Play a match:** 30 s auto, 2:00 teleop, with each season's own scoring.
- **Take on challenges:** sprints, scoring blitzes, auto runs and precision parking.
- **Build your own field** with goals, zones, ramps, gates and conveyors, then play it.
- **Set up your robot:** size, drivetrain, speed, intake, lift, arm and claw.
- **Export** a PNG of your path or record a WebM video of the run.

Quick keys: `WASD` drive · `Q`/`E` rotate · `Shift` boost · `Space` stop · `F` intake · `G` score · `C` camera · `R` reset · `Esc` pause. Everything can be remapped in Settings.

It's an unofficial practice tool, not a *FIRST* product. Fields follow the official game manuals, and anything we had to measure off a drawing or simplify is listed on each season's **Field info** panel. The full feature list, sources and how to add a new season are in [`simulator/README.md`](simulator/README.md).

Best in Chrome or Edge. It needs WebGL.

---

## Files

```
index.html          the website
scorer.html         BIOBUZZ scorer, full-screen version
simulator/          the FTC simulator
  index.html        menu
  seasons/          one page per season
  js/  css/  assets/
README.md           you're reading it
```

## Updating things

- **Website:** edit `index.html` and push. The site updates in a minute or two.
- **New season in the simulator:** see "Adding a future season" in `simulator/README.md`.
- **Scores and rules:** always check the latest official game manual. The scorer and simulator are only as right as the manual version they were built from.

---

*FIRST*® and *FIRST*® Tech Challenge are trademarks of *FIRST*. This site and the simulator are made by G-Force #19013 and aren't official *FIRST* products.
