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
    rest: [0.5, 0.4, 1.2, -6, 3]   # thumbnail: the prompt and a sticky being written, the phone turned a little
    # [seconds, x, y, zoom, yaw, pitch]: straight on whenever something is
    # being done (the invite, writing the sticky, voting), a light turn (6 degrees)
    # only on the wide shots of the canvas between them. Moves take 2 s, eased
    # gently at both ends; turns hold still while a shot holds.
    camera:
      - [0, 0.5, 0.5, 0.98, -6, 3]     # the whole phone on the canvas; Rob asks for a quick brainstorm
      - [3.6, 0.5, 0.5, 1.0, -6, 3]
      - [5.6, 0.5, 0.64, 1.25, 0, 0]   # straight on: the invite; join
      - [8.0, 0.5, 0.64, 1.25, 0, 0]
      - [10.0, 0.5, 0.36, 1.3, 0, 0]   # straight on: the prompt and a sticky being written
      - [21.2, 0.5, 0.38, 1.3, 0, 0]
      - [23.2, 0.5, 0.5, 1.0, 6, -3]   # back on the canvas: time to vote
      - [24.0, 0.5, 0.5, 1.0, 6, -3]
      - [26.0, 0.5, 0.64, 1.25, 0, 0]  # straight on: start voting
      - [28.6, 0.5, 0.64, 1.25, 0, 0]
      - [30.6, 0.5, 0.44, 1.22, 0, 0]  # straight on: voting
      - [35, 0.5, 0.44, 1.22, 0, 0]
---

Placeholder case study.
