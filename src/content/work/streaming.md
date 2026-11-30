---
title: Streaming
summary: Placeholder summary. Replace with a one-line description of the project.
role: Product designer
year: "2026"
order: 23
cover:
  aspect: 0.684   # 422 × 617, like the other phone covers
  shader: gradient
  angle: 140
  palette: lemon
  alt: An iPhone app streaming formatted text in word by word, with sliders that tune how the text reveals itself
  video:
    webm: images/work/streaming-6.webm
    mp4: images/work/streaming-6.mp4
    poster: images/work/streaming-6.jpg
    start: 7.4
    device: iphone-3d   # the iPhone 18 Pro in 3D (phone-3d.ts), Deep Black
    finish: black
    rest: [0.5, 0.5, 1, -5, 2]   # thumbnail: the whole phone, the text fully streamed in, turned just enough to show its side and buttons
    # [seconds, x, y, zoom, yaw, pitch]: the whole phone a little turned at the
    # start and end (its edge and buttons catch the light), straight on and in
    # close while the text streams and the sliders are tuned. Moves are long and
    # eased; the turn holds still while a shot holds.
    camera:
      - [0, 0.5, 0.5, 1, -5, 2]
      - [1.2, 0.5, 0.5, 1.01, -5, 2]
      - [3.0, 0.5, 0.32, 1.25, 0, 0]   # the text streams in
      - [6.2, 0.5, 0.34, 1.26, 0, 0]
      - [8.0, 0.5, 0.74, 1.25, 0, 0]   # tuning the sliders
      - [14.0, 0.5, 0.75, 1.26, 0, 0]
      - [15.8, 0.5, 0.32, 1.25, 0, 0]  # streaming again
      - [18.0, 0.5, 0.34, 1.26, 0, 0]
      - [19.7, 0.5, 0.5, 1, -5, 2]
---

Placeholder case study.
