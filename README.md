# 亓月 QiTide Studio

专为 **亓月（QiTide）** 定制的零 SDK WebGL2 Live2D 动画与面捕工作台，基于开源引擎 [Misakago/langcore-live2d-studio](https://github.com/Misakago/langcore-live2d-studio)（AGPL-3.0）二次开发。

## 核心特性

- **亓月专属 83 件精拆模型**：青白兽耳运动服女仆，双层挑染长发、立体兽耳、女仆发箍、肩带褶边与毛绒尾巴独立绑定。
- **连续单嘴变形（`mouthBend`）与吐舌优化**：闭嘴 ↔ 微笑 ↔ 大笑 ↔ 震惊「O」全程同一张嘴连续形变，零透明度叠化；外露舌头宽度稳定并自动限宽在嘴型开口内，窄口不穿帮。
- **耳朵与尾巴独立控制**：
  - 左/右耳独立耷拉、竖起、单耳卖萌姿态预设及精细滑条；
  - 左耳晃 / 右耳晃 / 双耳晃独立物理弹簧抖动触发；
  - 尾巴左/右侧方向切换（绕身后平滑过渡）、摇一下、持续自主摇摆、翘起/垂下与收拢/展开控制；
  - 在摄像头、iPhone VTS 或鼠标跟随面捕开启时均可随时叠加操作，不打断面捕。
- **同步合并上游新特性（至 `#409`）**：
  - 480 Hz 固定步长、帧率无关物理与临界阻尼柔和限位（`#392`）；
  - 麦克风 DC 偏移消除与自适应噪底口型包络（`#392`）；
  - OBS 透明源本地物理（`?physics=local`）与直播期间暂停 Studio 绘制省性能开关（`#403`、`#407`）；
  - 摄像头面捕可选 30 / 60 FPS 帧率上限（`#404`）。
  - *注：保留本地自研渲染与物理引擎模块以完整支持上述亓月专属定制功能，未切换至上游 `#413` 的外置 `banana-live2d-player` 包。*

## 在线体验（GitHub Pages）

- 网页版地址：<https://mizauka.github.io/langcore-live2d-studio/>
- 每次推送到 `main` 分支后，GitHub Actions（`.github/workflows/deploy.yml`）会自动执行角色包完整性检查、全量单元测试、生产构建与无损 WebP 纹理压缩，并发布至 GitHub Pages。
- 首次启用仅需在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。

## 本地运行

```bash
npm install
npm run dev
```

## 构建与检查

```bash
npm run build
npm run check:packs
node --test tests/earTailControl.test.mjs tests/mouthBend.test.mjs tests/physicsGravity.test.mjs tests/physicsFrameRate.test.mjs tests/physicsSoftLimit.test.mjs tests/obsLocalPhysics.test.mjs tests/webcamFrameRate.test.mjs
```

## 许可协议

- 引擎源码沿用上游 [AGPL-3.0](LICENSE) 协议，鸣谢 [Misakago/langcore-live2d-studio](https://github.com/Misakago/langcore-live2d-studio)。
- 亓月（QiTide）角色美术素材版权归原作者 **Mizauka** 所有（详见 `public/characters/qitide/LICENSE.md`）。
