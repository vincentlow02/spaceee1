# Material images and supplier marks

Material Library presentation fields live with each canonical profile in
`lib/materials/materials.js`. Add approved product images under this folder
and point that Registry entry's `imageSrc` at the local public URL. Store
supplier marks under `public/suppliers/` and reference them through the
supplier's `logoSrc` field.

The Oak Knotty E190 product texture and Tokyo Koei supplier SVG are official
assets downloaded from the product and corporate pages linked in its Registry
entry. Keep the corresponding source URLs alongside future materials.

The Cement 02 / EA6652K card uses the sharper material image from its [TECTURE
product variation page](https://www.tecture.jp/product_variations/190965). That
page identifies the exact model as EA6652K; `sourceUrl` remains the KMEW product
page. The KMEW SOLIDO product page provides an actual inline-use `logo.svg`,
copied to `public/suppliers/kmew-solido.svg` and used directly by the card.

The Japanese Igusa card uses the user-provided close-up photograph at
`japanese-igusa-texture.jpg`. Kouhin's [official sample product page](https://www.kouhin.com/c/sample/sample10)
remains the source link for the material.

The Jute card uses the LMT15107 product image from Wako-Dou's [Lilycolor
Materials listing](https://www.wako-dou-store.com/view/item/000000013531).
The page identifies the product as woven Jute (黄麻), manufactured by Lilycolor.

Kouhin and Lilycolor supplier marks use the original PNG wordmark assets served
by their websites. They are referenced directly from the Material Registry;
there are no SVG wrapper files pretending to be vector logos. Tokyo Koei's
official mark is an actual SVG.

Suggested filenames:

- `coke-can.png` → material ID `coke-can`
- `black-can.png` → material ID `blackcan`
- `tissue.png` → material ID `tissue`

Material Library images use a fixed crop for consistent card sizing. Composer
slot images continue to show the whole photograph with `object-fit: contain`.
When a Library image or logo is missing, the card displays a neutral fallback.

The former Koeido EB-02 and AL-03 records were removed from the active Registry.
Their sample photographs are not mapped to replacement materials. The independent
Sekaido silver metallic-effect and black transparent PVC profiles must use their
own evidence and prompts; no substrate, product identity, or historical image
properties are inherited.

`natural-rubber-01.jpg` is the user-provided Natural Rubber reference photo.
The same local asset is displayed by MaterialCard and remains available to the
material-image workflow. Spatial Qwen generation uses the fixed text prompt,
not the material photograph.

`tilepark-prague-rf400.png` is the user-provided TILE PARK Prague Tile reference
photo for product RF-400. It is displayed in the Material Library using the
existing image crop. The registry records only the supplied ceramic, color,
surface, and finish description; product dimensions and a supplier product URL
remain unverified. Spatial generation uses the fixed text prompt and does not
send this photograph to Qwen. The current Teachable Machine model has not been
verified or trained for this material, so live recognition is not claimed.
To enable it:

1. In the Teachable Machine image project used for Spaceee, add a class named
   `Prague Tile` (or `tilepark-prague-rf400`) and train it with representative
   photographs of this tile. Include examples from the expected camera distance,
   orientations, lighting, and the three recognition-box framing positions.
2. Retrain and export the project as a TensorFlow.js image model, then host its
   `model.json`, weight files, and `metadata.json` together.
3. Set `NEXT_PUBLIC_TEACHABLE_MODEL_URL` to that model folder URL using the
   existing configuration; do not change the recognition threshold.
4. With the deployed model, verify that each camera box returns the class
   `Prague Tile` (or the canonical ID) for this sample and that
   `materialIdFromRecognitionLabel` resolves it to
   `tilepark-prague-rf400`. Also verify the other existing classes still
   classify correctly before enabling production recognition.

`natsusobiku-ametsuchi-01.jpg` is the user-provided Ametsuchi 01 Kinari linen
photo, cropped to the full 4:3 fabric-texture area and optimized from PNG to
JPEG for the Material Library. The registry uses the Cultural concept category
as requested, while retaining the Fabric material category. Spatial Qwen
generation uses its fixed text prompt and does not send this reference photo.
The Teachable Machine model has not been retrained or verified for this sample;
add `Ametsuchi Linen` (or `natsusobiku-ametsuchi-01`) as a class, retrain and
host the model, then verify all three recognition positions and the existing
classes before enabling production recognition.

`daiso-shoji-paper-01.png` is the user-provided DAISO Shoji Paper texture.
There is no product URL or verified model number. MaterialCard displays this
exact local asset without an external-link control. Spatial generation carries
the paper qualities through text only.

`wool-felt-01.png` is the user-provided Wool Felt texture. No product URL,
brand, model, thickness, weight, or exact fiber composition is claimed.
MaterialCard displays the local photo without an external link, while the
existing prompts keep its non-woven felt identity. The photo is not sent in a
spatial generation request.

`bamboo-slat-01.png` is the user-provided Bamboo slat texture. No product URL,
brand, model, or exact processing dimensions are claimed. MaterialCard uses
the local photo without an external link. The existing spatial prompt describes
the narrow vertical slat structure without sending the photo to Qwen.

`cork-01.jpg` is the user-provided natural cork texture reference. It is
registered as Cork in the Natural concept category; no product, supplier, or
physical specifications are claimed. The reference image is displayed in the
Material Library, while spatial generation uses the text-only material record.

`acrylic-sheet-01.png` is the user-provided clear Acrylic Sheet photo. It is
used as the Material Library image and reference image for the existing Acrylic
Sheet entry. No product URL, brand, model, thickness, or exact optical
measurement is claimed.

`black-transparent-pvc-01.png` is the user-provided Black Transparent PVC
photo, displayed by its Material Library entry. `sekaido-silver-metallic-01.png`
is the user-provided Sekaido Silver Metallic Finish photo, displayed by its
Material Library entry. No product specifications beyond the user's material
identifications are claimed.

`split-marble-gray.png` is the user-provided digital texture reference for the
existing Split Marble Gray identity. The linked product information determines
its Natural Stone identity; the photograph determines its fine gray-and-white
granular appearance and must not be reclassified as granite from appearance.

Spatial generation currently uses `qwen-image-2.1-turbo` with only the fixed
base-room image. No Material Library photograph is attached to the Qwen request;
material identity and appearance are carried by each Registry spatial prompt.

## Material Profile V2 (2026-10-27)

The same canonical Registry now exposes `profileV2` and
`getMaterialProfileV2(materialId)`. The active Registry contains 15 material IDs;
the removed Koeido IDs are not selectable and are not used in new prompts.
Cork uses the existing ID `cork`, not the handoff's proposed `cork-01`.

Original handoff photographs are preserved under `reference-samples/` with
explicit mappings and SHA-256 checksums in V2 evidence sources. Existing card
images remain tagged as legacy presentation, not independently verified sample
evidence. The two disputed silver photos are unassigned; no Acrylic image is
mapped to Aluminum. DAISO Bamboo is a chopsticks sample in V2, while legacy slat
prompts remain unchanged for compatibility in this data integration phase.

The descriptions above document the legacy implementation. They do not approve
physical or optical claims in V2. See
`docs/materials/MATERIAL_PROFILE_V2_PHASE1.md` for evidence states, conflicts,
the full file inventory, validation and the future compiler integration path.
