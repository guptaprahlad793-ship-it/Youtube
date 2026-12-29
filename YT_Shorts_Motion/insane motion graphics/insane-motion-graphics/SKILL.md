---
name: insane-motion-graphics
description: >-
  Creates bespoke, studio-grade 16:9 (1920x1080, 60fps) motion graphics videos
  perfectly synced to an uploaded voiceover across three distinct rendering
  styles (Style A: Luminous Glassmorphism, Style B: Crisp 2.5D Vector,
  Style C: Obsidian High-Bloom Kinetic) with automatic silence removal,
  curated brand color palettes, anti-template creative direction, and pro
  layered SFX. Use whenever the user uploads this skill or asks to generate
  motion graphics from a voiceover.
---

# Insane Motion Graphics

This skill guides you through directing and rendering bespoke, broadcast-quality **16:9 (`1920x1080`, 60fps)** motion graphics videos tightly synced to a user's voiceover, with automatic silence removal, style recommendation, brand color palette selection, fresh script-driven visual storytelling, and pro layered SFX.

Never skip the interactive approval gates: **environment check -> voiceover -> style selection -> brand palette selection -> bespoke creative direction & render -> visual QA**.

---

## Mandatory Workflow

### Step 1: Environment & Prerequisite Check (Run Immediately on Activation)

Before asking for a voiceover, silently inspect the user's machine by running:

```bash
node ./scripts/check_env.mjs
```

*(If `node` itself is not installed, detect that via shell check.)*

**Required dependencies for this pipeline:**
1. **Node.js (v18+)** — runs the audio envelope mapper, studio DSP SFX synthesizer, and Chrome CDP frame capture.
2. **FFmpeg & FFprobe** — removes voiceover silence, normalizes loudness, encodes `1920x1080 @ 60fps` H.264 video, and muxes stereo AAC audio.
3. **Google Chrome or Microsoft Edge** — renders deterministic GPU-accelerated HTML5 Canvas + CSS3D frames at `1920x1080`.
4. *(Note: This skill's default pipeline does **not** require heavy Whisper or Remotion installs to generate 60fps broadcast videos — only prompt to install tools that are actually missing.)*

**Branching Rule:**
- **If any required dependency (`Node.js`, `FFmpeg/FFprobe`, or `Chrome/Edge`) is missing:**
  - Stop and inform the user clearly which tools are missing and why they are needed.
  - Ask explicitly: *"These required tools are missing on your computer: [list]. Would you like me to install them for you?"*
  - Only install after the user confirms, then re-verify with `scripts/check_env.mjs`.
- **If all required dependencies are already installed:**
  - Skip setup talk completely and proceed straight to **Step 2**.

---

### Step 2: Request the Voiceover File

Ask the user to upload (or share the file path of) their **voiceover audio file** (`.mp3`, `.wav`, `.m4a`, etc.) to generate the 16:9 motion graphics video.

Wait for the user to provide the voiceover file before proceeding.

---

### Step 3: Analyze Voiceover, Remove Silence & Recommend a Style

Once the user provides the voiceover file:

1. **Locate the audio file** (if uploaded in chat, retrieve its path from the uploaded media / conversation transcript).
2. **Remove dead silence and map speech timing** by running:
   ```bash
   node ./scripts/trim_vo.mjs "<input_audio_path>" "<work_dir>"
   ```
   This creates `vo_trimmed.wav` (leading/trailing silence removed, mid-pauses > `0.14s` tightened to a natural `0.06s` breath, normalized to `-15 LUFS`, `48kHz` stereo) and prints a `100ms` speech energy timeline.
3. **Listen to `vo_trimmed.wav`** (using `read_file`) to transcribe every word, understand the narrative tone/emotion, and map exact phrase timestamps to `0.05s` accuracy.
4. **Recommend the single best-fitting style** based on the voiceover's actual content and energy:
   - Recommend **Style A** for conceptual narratives, retention/psychology essays, SaaS/fintech storytelling, or dramatic light-vs-dark emotional contrast.
   - Recommend **Style B** for concrete numbers, timelines, comparisons, speed/efficiency gains, cost/ROI stats, or crisp educational breakdowns.
   - Recommend **Style C** for punchy creator hooks, agency pitches, bold manifestos, or high-bloom typography-driven statements.
5. **Present all 3 styles clearly and ask which one they want**, placing **`(Recommended)`** next to the best-fitting style with a one-line reason:
   - **Style A — Luminous Glassmorphism & Ethereal Depth:** Velvety ambient gradient meshes, Light <-> Dark polarity flips, Fresnel rim-lit silhouettes, frosted 3D glass visuals, optical lens flares, shallow depth-of-field, and bold condensed impact typography.
   - **Style B — Crisp 2.5D Vector Precision:** High-contrast clean vector geometry, bold flat-3D metaphors, vibrant neon glow highlights, crisp stroke animations, and punchy light/dark contrast cuts.
   - **Style C — Obsidian High-Bloom Kinetic:** Deep moody dark aura mesh, subtle architectural grid, per-word scale-blur-snap typography with heavy white optical bloom, glowing wireframes, Z-axis fly-through wipes, and undulating liquid neon rings.

Wait for the user to choose a style before proceeding.

---

### Step 4: Offer 5 Brand Color Palettes (+ Custom Brand Option)

Once the user selects a style, read [brand_palettes.md](./references/brand_palettes.md) and present **5 curated brand color palettes**, marking the most natural fit for their selected style as **`(Recommended)`**:

1. **Cobalt & Ice** — Deep Cobalt, Ice White, Obsidian Navy, Optical Cyan
2. **Obsidian & Royal Violet** — Deep Void Black, Royal Violet, Electric Lilac, Pure White
3. **Emerald & Slate** — Deep Forest Obsidian, Electric Emerald, Mint Glow, Soft Mist
4. **Crimson & Charcoal** — Charcoal Void, Signal Crimson, Warm Amber, Crisp Paper
5. **Champagne Gold & Midnight** — Midnight Navy, Metallic Gold, Warm Coral, Soft Ivory

Always explicitly ask:
> *"Which color palette would you like me to use? Or if you have your own brand colors (hex codes or color names), share them and I will build the motion graphics using your exact brand palette."*

Wait for the user to choose a palette or provide custom colors before generating.

---

### Step 5: Bespoke Creative Direction, Build & Render (`1920x1080`, 60fps)

Before writing a single line of HTML, read BOTH:
- [creative_direction_engine.md](./references/creative_direction_engine.md) *(Anti-Template Playbook & 12 Compositions)*
- [style_dna.md](./references/style_dna.md) *(Pure Surface, Lighting, Typography & Motion Grammar)*

Start every project from the clean blank bootstrap [harness.html](./templates/harness.html) — **never clone scenes, cards, or layouts from a previous video**.

#### Non-Negotiable Anti-Template & Visual Craft Rules
1. **Invent Fresh Script-Born Metaphors Every Time:** Every visual element must be born directly from the nouns and verbs in *this specific voiceover*. Never force calendars, coins, circular rings, tilted white cards, zigzag underlines, or peeking avatars unless the script genuinely calls for them.
2. **Enforce Spatial Composition Variety:** Pick a **different composition archetype** (from the 12 archetypes in `creative_direction_engine.md`) for every scene. **Hard Limit:** Use an Asymmetric Left/Right split **at most ONCE** per video — fill the rest of the video with Full-Bleed Centerpieces, Panoramic Horizontal Flows, Diagonal Split-Screens, Pure Kinetic Type Takeovers, Mid-Frame Morphs, Macro Close-Ups, 3D Horizons, Infinite Grids, or Portal Dives.
3. **Continuous Visual Momentum:** Connect scenes with match-cuts, object morphs, Z-dolly dives, Dutch rolls, or Z-fly-throughs rather than generic slide-deck fades.
4. **Zero Unreadable Card Text / Zero Visual Clutter:** Never put paragraphs or tiny labels inside UI cards. Display only **1-3 bold readable words** per beat alongside clean, self-explanatory visual motion.
5. **Exact Word-Level Synchronization:** Lock every visual reveal, physical action, number roll, polarity cut, and camera peak to the `100ms` speech timeline of `vo_trimmed.wav`.
6. **Native 16:9 Widescreen (`1920x1080`, 60fps):** Choreograph natively across all 1920px width with continuous subtle living drift (`2-4%`) and `3-4%` fine anti-banding dark film grain.

#### Non-Negotiable Pro Audio & SFX Rules
1. **Use `./scripts/pro_sfx_engine.mjs`** to mix `vo_trimmed.wav` with exact beat-synced SFX into `final_audio.wav`.
2. **Whoosh Quality Rule:** Always use `addAcousticWhoosh()` (flat Butterworth `Q=0.707` pink-noise cloth-air displacement + physical low-end air gust + stereo fly-by). **Never** use harsh high-Q resonant static or pure sine hums as whooshes.
3. **Full Cinematic Palette:** Combine **tension risers** before transitions/reveals, **multi-layer cinema impacts** on hero cuts/keywords, **glossy glass pops / coin shimmers** on UI/data hits, **game-style score tally counters (`addGameCounterTally()`)** whenever numbers, percentages, currency, or metrics count up on screen, **downlifters** on drops/power-downs, and a subtle warm harmonic ambient bed.
4. **Voiceover Clarity First:** Keep the trimmed voiceover crystal clear front-and-center (`mean ~ -16.5 dB`, `peak <= -2.5 dB`, zero clipping).
5. **Mandatory Audio QA:** Listen to `final_audio.wav` with `read_file` before rendering the video to verify smooth warmth, zero harshness, and tight beat sync.

#### Render & Output
1. Write the bespoke `scene.html` (exposing `window.renderAt(t)`) inside a temporary scratch directory so the user's workspace stays tidy.
2. Render the `1920x1080 @ 60fps` MP4 directly into the user's active workspace folder using:
   ```bash
   node ./scripts/render_cdp.mjs "<scene.html>" "<final_audio.wav>" "<output.mp4>" <duration_sec> "<preview_frames_csv>"
   ```
   *(If headless Chrome CDP loopback is blocked by a sandbox, retry only the `render_cdp.mjs` command with sandbox bypass while keeping prep/audio steps sandboxed.)*

---

### Step 6: Mandatory Visual & Technical QA Gate (Never Skip!)

Before presenting the final video to the user:
1. **Inspect every captured hero preview frame** (`previews/hero_*.jpg`) using `read_file`. Check strictly for:
   - **Template Check:** Confirm scenes do NOT repeat the same `Left Prop | Right Text` layout and feel genuinely bespoke to the script.
   - **Visual Integrity:** Confirm zero missing canvas draws, zero JS errors, zero text overlaps, zero clipping, and crisp palette contrast.
2. If **any** visual defect or template-like repetition is spotted, fix `scene.html` and re-render immediately.
3. **Verify the final MP4** with `ffprobe` to confirm `1920x1080`, `60fps`, `h264`, `aac 48kHz stereo`, and exact duration.
4. Present the clickable file link to the finished MP4 with a concise summary of the bespoke scenes and synced audio cues.
