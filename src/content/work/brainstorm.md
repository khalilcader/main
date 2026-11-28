---
title: Brainstorm
summary: Placeholder summary. Replace with a one-line description of the project.
role: Product designer
year: "2023"
order: 11
cover:
  aspect: 0.684   # 422 × 617, like the other phone covers
  shader: gradient
  angle: 140
  palette: coral
  alt: FigJam on iPhone, joining a timed sticky brainstorm, writing a sticky to answer the prompt, then voting on the team's ideas
  video:
    webm: images/work/brainstorm-3.webm
    mp4: images/work/brainstorm-3.mp4
    poster: images/work/brainstorm-3.jpg
    start: 14
    device: iphone-3d   # the iPhone 18 Pro in 3D (phone-3d.ts)
    finish: glacier
    rest: [0.5, 0.4, 1.2, -16, 6]   # thumbnail: the prompt and a sticky being written, the phone turned a little
    # [seconds, x, y, zoom, yaw, pitch]: bold turns (up to ~24 degrees) on the wide
    # shots, gentler ones (5-9) in close on the text so it still reads; each turn
    # is held still while its shot holds (a slow turn slid the rim's highlight
    # across pixels), changing only with a move.
    camera:
      - [0, 0.5, 0.5, 0.95, -22, 8]    # the whole phone on the canvas; Rob asks for a quick brainstorm
      - [4.6, 0.5, 0.5, 0.97, -22, 8]
      - [5.8, 0.5, 0.64, 1.3, 20, -10] # the invite; join
      - [8.3, 0.5, 0.64, 1.32, 20, -10]
      - [9.5, 0.5, 0.36, 1.35, -8, 6]  # in close: the prompt and a sticky being written
      - [21.6, 0.5, 0.38, 1.37, -8, 6]
      - [22.8, 0.5, 0.5, 0.97, 24, 6]  # back on the canvas: time to vote
      - [24.2, 0.5, 0.5, 0.99, 24, 6]
      - [25.4, 0.5, 0.64, 1.3, -18, -10]
      - [28.8, 0.5, 0.64, 1.32, -18, -10]
      - [30, 0.5, 0.44, 1.25, 9, 5]    # in close: voting
      - [35, 0.5, 0.44, 1.27, 9, 5]
---

Placeholder case study.
