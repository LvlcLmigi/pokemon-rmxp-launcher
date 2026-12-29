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
