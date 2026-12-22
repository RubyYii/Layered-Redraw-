# 初雪画册的画法和素材

本轮的目标是让同一只三花猫在小图里也有可以辨认的动作。水彩页里，小满抬起爪子看一片雪，身后有来时的脚印。剪纸页里，它停在坡上，抬头看飞过的红胸鸟。两页都保留三色毛、朝向和长围巾，换了动作、构图和画材。旧版《小满的旅行》保留在画册。

## 可以借鉴的地方

| 参考 | 在画室里的处理 |
| --- | --- |
| [N. Ahsan 的水彩教程](https://tips.clip-studio.com/en-us/articles/9418)讲到由浅到深、少量强调色和彩色阴影 | 雪地用粉蓝和淡紫留出空间，窗光和小满的围巾做两个暖色落点，脚下用几层蓝紫色阴影。 |
| [Kevin Farias 的环境着色示例](https://tips.clip-studio.com/zh-tw/articles/7953)让角色随场景和时段变化 | 人物和背景分别调色。月夜的雪地压暗得更多，保留窗光、雪花和脸上的暖边。晚霞会改变长影的方向。 |
| [Eric Carle 介绍拼贴的做法](https://eric-carle.com/faq-items/how-do-you-make-your-pictures/)时谈到先给纸做纹理，再剪出色块 | 用可单独移动的树枝、鸟、林带和猫组合剪纸画。几何边缘有轻微起伏，前景和远山的明暗有区别。 |
| [《Dordogne》美术访谈](https://www.gamedeveloper.com/design/q-a-hand-painting-the-watercolor-world-of-i-dordogne-i-)谈水彩如何承载童年的记忆 | 两幅画各保留一个日常瞬间。竖版把小满移近窗光或飞鸟，横幅留出通向远处的视线。 |
| [Procreate Page Assist](https://help.procreate.com/procreate/handbook/page-assist/interface)用缩略图浏览各页 | 画室底部改成原作和保留版本的缩略图，两边可以独立选版本查看差异。 |

以上是本项目的设计取舍。参考作品、截图、笔刷、字体均未打入画室。没有调用其他绘画软件的着色引擎。

## 素材和可编辑范围

- [雪谷背景](../skills/redraw-in-layers/assets/editor/winter/valley.png) 1536 × 1024 和[透明小满](../skills/redraw-in-layers/assets/editor/winter/kitten.png) 1254 × 1254 由内置 ImageGen 分开生成，使用下方的文字提示，没有输入参考图。两个 PNG 按生成时的内容保存，用于此本地原型。离线画室不调用生成服务。
- [水彩页](../skills/redraw-in-layers/assets/editor/winter/first-snow.svg)用相对路径引用两个 PNG。构建器把原始数据嵌入 HTML。画室打开时再组合为可保存的自包含画稿。围巾用轮廓、红色范围与颜色矩阵局部改色，毛发和衣物仍在同一张位图上。换色后在极端放大下可能看到边界。
- [剪纸页](../skills/redraw-in-layers/assets/editor/winter/paper.svg)由项目内直接编写的 SVG 形状、渐变和纹理滤镜组成。[画面效果](../skills/redraw-in-layers/assets/editor/daily-art.js)在副本中计算脚印、落雪、光色和窗光。雪花的分布可复现。雪停后背景原有的几点白色颜料会保留。
- 月夜是同一张水彩画的另一种打光和构图。光色属于美术预设，不能推算任意照片的光源。自选照片可以整张调色、加文字与贴图，画室不会从普通照片中分离人物或生成姿势。
- 本地原型保留生成记录，尚未发布。若以后对外发布，项目维护者应确认素材许可范围。

## 生成提示词原文

### 雪谷背景

内置 ImageGen，普通背景，独立生成。

```text
Use case: illustration-story. Create ONE original full bleed horizontal 3:2 landscape painting, an exquisite contemporary picture-book illustration of a hush of snow at twilight. This is the empty environment plate in an illustrated picture book; NO animals, NO characters or people in this particular image. Genuine tactile watercolour on cold press paper with softly bleeding edges, playful gouache accents and dry colored pencil, imperfect wet-in-wet blooms, glowing and sophisticated, a scan of a hand-painted page edge to edge. A high country hillside at the very end of blue hour. A lyrical asymmetric composition. At the left third, quite small in the middle distance, a single characterful old steep-roofed cottage half buried in snow, with glowing apricot honey windows, a tiny chimney, a soft curl of illuminated smoke. Several tall, ink-indigo, snow-laden evergreens frame it from behind, some cut off by the left edge. Distant blue mountains dissolving in mist. A luminous dusky sky washed from intense prussian blue at the top into pale, opalescent powder blue and faded peach at the horizon with a few tiny snow specks, no sun, no moon. The right half is mostly OPEN and tranquil with just softly blurred misty hills and distant forest. The foreground is an expansive empty rolling snow bank, flowing diagonally in a gently curved shape, its upper edge a little above halfway up the right side. The entire lower 40 percent is open creamy pale snow, with delicate transparent blue and periwinkle shadow pools and very soft pink reflected light, light pigment granulation, and only a few dried ochre seed heads at the extreme bottom left margin. The center, the right side, and the lower foreground must have plenty of negative space for a character to be added separately later. NO footprints, no tracks, no paths, NO animals. Sparse and atmospheric, bold shapes, clear soft to sharp edge hierarchy, restrained winter blues offset by that beautiful tiny warm light from the windows. No lettering, no text or symbols, no border or frame, no grid, no watermark, no mockup, no flat vector style, no 3D, no digital glow effects and no photorealism.
```

### 透明角色

内置 ImageGen，透明背景，独立生成。

```text
Use case: illustration-story. Create a single full body TRANSPARENT character cutout for an original, finely illustrated watercolour picture book. One very charming small calico KITTEN sits in 3/4 side view on its haunches, facing LEFT, gazing up and slightly left into mid-air in gentle astonishment at its first snowfall. Exactly ONE front paw is lifted and gently curled in front of its chest as if to catch one tiny snowflake, one other front paw supports it, a bushy tail with cinnamon and dark bands curls out to the right along the ground. Natural feline anatomy. The nose is tilted up. A wonderfully expressive, endearing, recognizable face with bright dark round eyes, pinpoints of reflected light, fine whiskers, small triangle peach nose, soft round snowy-white cheeks. Not cartoon anime, not photorealistic. Fur is predominantly ivory-white, one patch of light burnt orange over the far ear on the left, deep indigo charcoal over the nearer ear to the right, warm caramel and deep blue-black markings on its back. It wears a beautiful, vivid POMEGRANATE CRIMSON RED (true ruby red, not orange) knitted wool scarf, tied snugly at the neck, single short end fluttering gently out towards the right, a softly frayed edge, little knitted brushmarks. Very faint wisps of white powder on it. Restrained tenderness, quiet personality, an arresting silhouette. Real hand-painted transparent watercolour and touches of opaque gouache, delicate granulation and visible dry brush strokes on textured paper, details only in the face. Dusky winter lighting with a soft warm sunset light from upper left catching the nose, ears and one cheek, cool periwinkle-blue watercolor shadows and reflected light from snow. No black contour, no white sticker outline, no ground, no cast shadow or oval, NO background, no loose snowflakes or effects, no other object. Entire figure visible with all paws and the entire tail, completely isolated against genuine transparent alpha. Leave a little transparent breathing space. Square canvas. No text, no lettering, no frame, no watermark.
```
