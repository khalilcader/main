import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Case studies: one markdown file per project in src/content/work/
const work = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/work' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    role: z.string(),
    year: z.string(),
    order: z.number().default(99),
    // Shelved: kept with its video and stills, but left off the site. Set
    // back to false (or delete the line) to bring it back.
    hidden: z.boolean().default(false),
    // The cover shown in the work strip on the home page.
    cover: z.object({
      // Width / height. Figma's row covers are 422 × 617 (portrait) and 771 × 617 (wide).
      aspect: z.number().positive(),
      // A screen recording shown in the glass device frame. Paths are relative
      // to public/, e.g. "images/work/name.mp4".
      video: z.object({
        webm: z.string().optional(),
        mp4: z.string(),
        poster: z.string(),
        // A full-device film's background extended past its edges (its poster,
        // padded by --extend of its width/height): behind the film, so a rest
        // framing can show more background than the film has.
        backdrop: z.string().optional(),
        // Optional dark-mode take of the same recording (same timing and framing):
        // shown when the site is dark (GlassFrame.astro).
        dark: z.object({ webm: z.string().optional(), mp4: z.string(), poster: z.string(), backdrop: z.string().optional() }).optional(),
        // Seconds into the video the cover rests on; it plays from here on
        // hover or when the cover is open.
        start: z.number().min(0).default(0),
        // Which device frame it plays in.
        device: z.enum(['iphone', 'iphone-notch', 'iphone-recorded', 'ipad', 'desktop', 'desktop-wide', 'desktop-mac', 'desktop-app', 'film', 'full', 'iphone-3d']).default('iphone'),
        // Optional camera that follows the interaction while it plays:
        // [seconds, x, y, zoom] keyframes, x/y being the point on the device
        // (0..1 across it) brought to the middle of the cover. The device also
        // drops out and back in around the loop (src/scripts/camera.ts).
        // Optional resting framing for the thumbnail: [x, y, zoom], like a
        // camera keyframe, held while the cover isn't playing.
        // iphone-3d may add a turn: rest [x, y, zoom, yaw, pitch], camera [t, x, y, zoom, yaw, pitch].
        rest: z.array(z.number()).min(3).max(5).optional(),
        camera: z.array(z.array(z.number()).min(4).max(6)).optional(),
        // iphone-3d: the phone's finish (iphone-18-pro.ts), Deep Black by default.
        finish: z.enum(['black', 'silver', 'glacier', 'burgundy']).optional(),
      }).optional(),
      // An animated background behind the media: "backdrop" is a grainy
      // studio-backdrop shader (src/scripts/backdrop-shader.ts).
      shader: z.enum(['backdrop', 'gradient']).optional(),
      // The gradient's colours: warm (stone rising to an ember glow), cool
      // (shades of sage), violet (lavender grey rising to a dusky violet glow)
      // blue (aqua mist rising to a baby-blue glow) or rose (blush rising to a
      // dusky rose glow), stone (pale stone rising to a soft warm-grey glow) indigo (periwinkle
      // mist rising to a soft periwinkle glow) cobalt (clear sky blue rising to a
      // rich Google-blue glow) orchid (pale orchid rising to a playful
      // orchid glow).
      palette: z.enum(['warm', 'cool', 'violet', 'blue', 'rose', 'stone', 'indigo', 'cobalt', 'orchid', 'lemon', 'teal', 'clay', 'lilac', 'olive', 'sand', 'mauve', 'coral', 'ember', 'iris', 'slate', 'mint', 'caramel', 'lagoon', 'fuchsia', 'linen', 'fog', 'lime', 'aqua']).optional(),
      // Turns the gradient (degrees) so the covers don't all glow from the
      // same side; 0 is deep at the top, glow at the bottom.
      angle: z.number().optional(),
      // A still image filling the cover.
      image: z.string().optional(),
      // Describes the cover for screen readers.
      alt: z.string(),
    }),
  }),
});

export const collections = { work };
