---
title: Voice Settings
summary: Placeholder summary. Replace with a one-line description of the project.
role: Product designer
year: "2026"
order: 17
cover:
  aspect: 0.684   # 422 × 617, like the other phone covers
  shader: gradient
  angle: 180
  alt: Voice settings in the Claude app, choosing a voice, its speed and how to talk
  video:
    webm: images/work/voice-settings-5.webm
    mp4: images/work/voice-settings-5.mp4
    poster: images/work/voice-settings-5.jpg
    start: 8.2
    device: iphone-3d   # the iPhone 18 Pro in 3D (phone-3d.ts), Deep Black
    finish: black
    rest: [0.5, 0.5, 1, -7, 3]   # thumbnail: the whole phone, centred, on the voice carousel, turned a little
    # [seconds, x, y, zoom, yaw, pitch]: each interaction framed as before, the
    # phone leaning gently toward it (at most 9 degrees: enough to show its
    # edge and the light moving over the glass, never so much that the screen
    # stops reading); the voice carousel, where the reading happens, straight
    # on. Turns change only with a move.
    camera:
      - [0, 0.5, 0.5, 1, -7, 3]
      - [0.5, 0.5, 0.5, 1, -7, 3]
      - [1.4, 0.55, 0.6, 1.2, 6, -3]     # tap the voice button: leaning toward it
      - [2.6, 0.55, 0.6, 1.2, 6, -3]
      - [3.5, 0.55, 0.4, 1.2, 5, 4]      # tap the gear
      - [4.4, 0.55, 0.4, 1.2, 5, 4]
      - [5.4, 0.5, 0.6, 1.2, -4, -2]     # the sheet comes up; first swipe
      - [7.3, 0.5, 0.6, 1.2, -4, -2]
      - [8.4, 0.5, 0.4, 1.2, 0, 0]       # straight on: drag the sheet up; swipe through the voices
      - [17.8, 0.5, 0.4, 1.2, 0, 0]
      - [18.8, 0.53, 0.5, 1.2, 8, 0]     # speed: Fast -> Slow
      - [22.5, 0.53, 0.5, 1.2, 8, 0]
      - [23.4, 0.46, 0.45, 1.2, -5, 2]   # drag the sheet down, close it
      - [24.3, 0.46, 0.45, 1.2, -5, 2]
      - [25.0, 0.5, 0.5, 1, -7, 3]
---

Placeholder case study.
