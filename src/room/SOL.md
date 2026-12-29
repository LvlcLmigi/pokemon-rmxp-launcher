# Sol portrait

Sol uses the face, neck, bob and facial expressions of pixiv Inc.'s **Sendagaya Shibu** (β Ver AvatarSample_1). Pixiv published this particular model under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The source file's VRM metadata also identifies it as CC0.

- [Pixiv model and license notice](https://vroid.pixiv.help/hc/en-us/articles/360012381793)
- [Source VRM in madjin/vrm-samples](https://github.com/madjin/vrm-samples/blob/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta/Sendagaya_Shibu.vrm)

This applies to that particular beta model. Other VRoid models have their own terms.

The bundled sol.glb keeps the portrait meshes, rig and selected facial morphs, with compact WebP maps. It uses material extras.part to identify the original material slots. The original clothing and lower body are excluded. The shader, jacket, bag straps, hairpin, earring, glasses, zipper and background are drawn by trainer.js. The other outfits are drawn from curves by wardrobe.js, fabrics and patterns included, and use no outside artwork. The static icon at src/ui/sol.webp comes from the default render.

Use the shelf portrait or **Room → Customize trainer**. The editor redraws on changes and keeps one snapshot for the shelf. It uses a separate WebGL 2 canvas so the bookcase can keep its normal camera. If that context cannot start, the default artwork remains visible. The only saved data is a small set of settings in the local library. Neither the model nor player choices are fetched from an online service.
