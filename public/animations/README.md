# Motion capture clips

Strut plays Mixamo animations listed in `manifest.json`. With no clips listed it
uses its built-in procedural motion.

## Adding a clip

1. On [mixamo.com](https://www.mixamo.com), pick an animation and click **Download** with:
   - Format: **FBX Binary (.fbx)**
   - Skin: **Without Skin**
   - Frames per second: **30**
   - For walks, leave **In Place** unticked so Strut can measure the stride.
2. Put the file in this folder.
3. Add an entry to `manifest.json`:

```json
{
  "clips": [
    { "id": "walk", "file": "walk.fbx", "label": "Catwalk", "kind": "walk" },
    { "id": "idle", "file": "idle.fbx", "label": "Catwalk idle", "kind": "idle" },
    { "id": "pose-1", "file": "pose-1.fbx", "label": "Hand on hip", "kind": "pose", "desc": "Mocap pose" }
  ]
}
```

- `kind: "walk"` drives the runway strut (the first walk listed is used).
- `kind: "pose"` clips play at the end of the runway, in order, and appear under **Poses → Motion capture**.
- `kind: "idle"` clips appear under Poses too.
- `clip` (optional) picks an animation by name when a file holds several (GLB files).

Mixamo animations are free to use in your own projects. Keep the repository private,
since publishing the raw files could count as redistributing them.
