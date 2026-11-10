# Trees, street props and HDRI: licenses

Everything here was downloaded on 2026-11-10. All of it is **CC0 1.0** from Poly Haven (https://polyhaven.com/license), so no attribution is required. Optional credit: "Models and HDRI by Poly Haven (CC0)". No NC/ND or ripped assets are used.

## paris/trees/plane_tree_jacaranda/ (plane_tree_lod2.gltf, textures/; simplified to about 18k triangles)
- Source: https://polyhaven.com/a/jacaranda_tree (1k glTF, plus the separate `leaves_alpha` 1k PNG)
- Authors: Rob Tuytel and Rico Cilliers / Poly Haven
- License: **CC0 1.0**
- Modified for heist-city. The original has 3.86M triangles and a 208 MB .bin, which is not usable in a browser. Changes:
  - Leaf cards were randomly thinned (LOD0 keeps 20% of cards, scaled 1.9x; LOD1 keeps 7.5%, scaled 3.0x). Each card was collapsed to one quad.
  - Twig components were thinned, and the trunk and branches were simplified with meshoptimizer through glTF-Transform.
  - Vertex colours were dropped (they were all white). The leaf material was changed from BLEND to MASK (alphaCutoff 0.45).
  - The leaf diffuse and alpha maps were merged into an RGBA PNG (`jacaranda_tree_leaves_green_1k.png`). An autumn recolour was derived from it (`jacaranda_tree_leaves_autumn_1k.png`), and the glTFs use the autumn one by default.
- It stands in for a Paris plane tree (platane). The species is a jacaranda, not a Platanus.

## paris/props/outdoor_table_chair_set_01/
- Source: https://polyhaven.com/a/outdoor_table_chair_set_01 (1k glTF). Author: James Ray Cock. License: **CC0 1.0**



## hdri/tears_of_steel_bridge_2k.hdr
- Source: https://polyhaven.com/a/tears_of_steel_bridge (2k .hdr). Author: Greg Zaal. License: **CC0 1.0**
- Shot in Amsterdam on 2016-10-31. Autumn, partly cloudy, sun about 18 degrees above the horizon.

## Not downloaded: CC-BY candidates on Sketchfab
These need a Sketchfab login to download. The license was checked through the Sketchfab API on 2026-11-10. Before committing any of them, confirm the uploader is the original author and record the attribution here.
- Fontaine Wallace, Paris (metadsign, uid 1a7c20af5680473e9d3a7ccadb314bad, about 100k faces). CC-BY 4.0.
- French Colonne Morris (maxgomes, uid 3092cbf7e3524781a82703cde08272db, about 169k faces). CC-BY 4.0.
- Bike Rack (Sam54123, uid bb71ca627c5c44aba68c610fbfa24cd2, about 8k faces). CC-BY 4.0.
- Vintage Bicycle (vlad.neko, uid 1795f6e907634afda88fdaf45f67b279, about 50k faces). CC-BY 4.0.
- Stone Bollard (nebulousflynn, uid a9070cd0cb03458f808313c3de401790, 20k faces). CC-BY 4.0.
