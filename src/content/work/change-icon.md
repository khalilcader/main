---
title: Change Icon
summary: Placeholder summary. Replace with a one-line description of the project.
role: Product designer
year: "2023"
order: 27
cover:
  aspect: 0.684   # 422 × 617, like the other phone covers
  shader: gradient
  angle: 160
  palette: fuchsia
  alt: The Figma app on an iPhone home screen, long-pressing its icon, choosing Change Icon, and picking a new app icon from a sheet
  video:
    webm: images/work/change-icon-6.webm
    mp4: images/work/change-icon-6.mp4
    poster: images/work/change-icon-6.jpg
    start: 9
    device: iphone-3d   # the iPhone 18 Pro in 3D (phone-3d.ts), Deep Black
    finish: black
    rest: [0.5, 0.5, 1, -7, 3]   # thumbnail: the whole phone, centred, on the Choose Icon sheet, turned a little
    # [seconds, x, y, zoom, yaw, pitch]: the lower half, where it all happens
    # (the dock, the menu, the sheet), the phone leaning gently toward each
    # step (at most 7 degrees); the sheet, where the reading happens, straight
    # on. Turns change only with a move; the loop ends on its first pose.
    camera:
      - [0, 0.5, 0.5, 1, -7, 3]
      - [1.8, 0.5, 0.5, 1, -7, 3]
      - [2.8, 0.5, 0.62, 1.2, 6, -3]     # long-press the icon: the menu, leaning toward it
      - [7, 0.5, 0.62, 1.2, 6, -3]
      - [7.8, 0.5, 0.64, 1.2, 0, 0]      # the Choose Icon sheet, straight on
      - [11, 0.5, 0.64, 1.2, 0, 0]
      - [12, 0.5, 0.62, 1.2, -5, -2]     # the new icon in the dock
      - [13.8, 0.5, 0.58, 1.12, -5, -2]
      - [14.6, 0.5, 0.5, 1, -7, 3]
---

Placeholder case study.
