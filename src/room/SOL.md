# Sol

Sol is based on pixiv Inc.'s **Sendagaya Shibu** (β Ver AvatarSample_1). Pixiv published this particular model under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The source file's VRM metadata also identifies it as CC0.

- [Pixiv model and license notice](https://vroid.pixiv.help/hc/en-us/articles/360012381793)
- [Source VRM in madjin/vrm-samples](https://github.com/madjin/vrm-samples/blob/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta/Sendagaya_Shibu.vrm)

This applies to that particular beta model. Other VRoid models have their own terms.

- **sol.glb** is made from the source file by `tools/pack-sol.py`. It keeps the head, hair, arms and hands, the skeleton and ten expressions. The original clothes and the rest of the body are left out.
- **wardrobe.js** draws the eight outfits from curves, fabrics and patterns included, and ties them to the skeleton. No outside artwork is used.
- **wardrobe-more.js** has 26 more outfits, drawn with the same tools.
- **bodies.js** has the eight body types. Clothes are cut to the chosen one.
- **hair.js** has 19 hairstyles. They comb the model's own locks along new lines, or make coils, braids and buns from them.
- **sol.js** has the shading, the accessories and all movement. The feet stay planted because the knees are worked out from where the hips are.

The look is a small set of settings in the local library. Nothing is fetched from an online service. When the system asks for less motion, Sol stands still.

## In the editor

Select Sol beside the shelf or choose Room → Customize Sol. Drag the figure to turn it.

- **Clothes** offers 34 complete sets. Each set remembers its own base and accent colors.
- **Layers** switches to Mix & match when you pick a piece. A dress replaces the top and bottoms. Switching back to a shirt restores the last bottom choice. Shorts and skirts include tights. Jackets replace the hidden sleeves so elbows can bend without two sleeve surfaces intersecting. Footwear and outerwear are independent.
- **Hair** has the three original cuts plus the 19 salon styles, build, expression and accessories.
- **Motion** previews 17 gestures. All gestures and Quiet each use a shuffled rotation. Breathing keeps the basic living pose without scheduling gestures. Launcher and system reduced motion take priority.

The 12 new clips in idles.js use normalized time and joint targets. sol.js blends the poses with gaze, breathing, finger curls and foot placement. Each wardrobe keeps up to four recent outfits per cached body type. Selecting a new color reuses the geometry.
