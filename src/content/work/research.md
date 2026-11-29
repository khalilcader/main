---
title: Tool Use
summary: Placeholder summary. Replace with a one-line description of the project.
role: Product designer
year: "2025"
order: 14
cover:
  aspect: 0.684   # 422 × 617, like the other phone covers
  shader: gradient
  angle: 250
  palette: teal
  alt: Claude on iPhone searching Slack, Calendar, Gmail and Google Drive, then summarising the week's most important items
  video:
    webm: images/work/research-16.webm
    mp4: images/work/research-16.mp4
    poster: images/work/research-16.jpg
    start: 29
    device: iphone-3d   # the iPhone 18 Pro in 3D (phone-3d.ts), Deep Black
    finish: black
    rest: [0.31, 0.3, 1.6, -6, 3]   # thumbnail: at 0:29, as in 2D: in close on the phone's top-left corner with teal around it and the Slack tool call, its right side running off the cover; turned a little
    # [seconds, x, y, zoom, yaw, pitch]: held shots on each step (typing the
    # request, the reply, each tool call, the summary), the whole phone at the
    # start and end so the loop is seamless. A gentle lean (at most 7 degrees)
    # while typing and on the summary; straight on wherever there's reading.
    camera:
      - [0, 0.5, 0.5, 1, -7, 3]
      - [1.5, 0.5, 0.5, 1, -7, 3]
      - [3.0, 0.5, 0.62, 1.25, 5, -3]     # typing the request, leaning toward the keyboard
      - [15.0, 0.5, 0.62, 1.25, 5, -3]
      - [17.0, 0.5, 0.3, 1.25, 0, 0]      # sent, and the reply: straight on
      - [23.0, 0.5, 0.3, 1.25, 0, 0]
      - [25.0, 0.5, 0.42, 1.25, 0, 0]     # Slack, Calendar, Gmail, Drive
      - [51.5, 0.5, 0.42, 1.25, 0, 0]
      - [53.5, 0.5, 0.6, 1.25, -5, -2]    # the summary
      - [55.5, 0.5, 0.6, 1.25, -5, -2]
      - [57.0, 0.5, 0.5, 1, -7, 3]
---

Placeholder case study.
