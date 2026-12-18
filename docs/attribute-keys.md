# Attribute keys (`toAttrKey`)

`toAttrKey(label)` (`common/utils/slug.utils.ts`) turns an attribute label into its key. It is a
mirror of `generateAttrKey` in `fillando-be` — it first looks the label up in `ATTR_KEY_OVERRIDES`
(normalized: NFC, trimmed, whitespace collapsed, lower-cased) and transliterates only on a miss:

| Label               | Key              |
| ------------------- | ---------------- |
| Тип пластику        | `polymer`        |
| Ефект поверхні      | `finish`         |
| Армування           | `reinforcement`  |
| Серія               | `series`         |
| Котушка в комплекті | `spool_included` |
| Вага філаменту      | `vaha`           |

The last row is not a TD-0002 dimension. It pins an existing key across a label change: the
mock's specification row reads «Вага філаменту», the stored label is «Вага», and the key is
recomputed from the label on every save — so renaming the label, in the admin or by migration,
would move `vaha` to `vaha_filamentu` and drop the dimension out of the sidebar, the facets and
any landing pinning it. Both labels therefore resolve to `vaha` (Plan-0005 I-27).

The first five are the catalogue filter dimensions of TD-0002 §5.2.1 (`fillando-meta`), so they
must be stable English identifiers rather than transliterated Ukrainian, and the table has to
match the backend's exactly.

## What drift breaks

Drift shows up in two ways.

- For `attributes[].k` and `required_attributes[].key` the backend recomputes the key from the
  label on save, so stored data stays consistent and the damage is confined to the admin edit
  form: on a category change `ProductEditForm` re-seeds required attributes by comparing
  `toAttrKey(attr.label)` against the server-stored `k`, so a key it cannot reproduce is taken for
  a custom attribute and a blank required row is submitted beside it (`ProductForm` runs the same
  effect but starts empty, so it only ever meets its own keys).
- `variant_type.key` is different — `toAttrKey` is its only author and the backend stores it
  verbatim, so drift there does reach the database and breaks the
  `variant_type.key === attributes[].k` join used by the product page and the edit form.

## Changing the table

Edit five places together:

1. `common/utils/slug.utils.ts`
2. its spec `common/utils/slug.utils.test.ts` (which pins the five pairs literally)
3. the table in this file (the code comment in `slug.utils.ts` still calls it «the table in
   `CLAUDE.md`»; `CLAUDE.md` points here)
4. `fillando-be/src/common/utils/attribute.utils.ts`
5. `fillando-be/scripts/migrations/normalize-attr-keys.js`

— then deploy the backend and run that migration.

`toSlug` deliberately does **not** consult the table: slugs are URLs, and routing them through
the overrides would rewrite product and vendor addresses.
