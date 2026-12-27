# 粒子编辑器（Electron）

按 Cocos Creator 3.8 的 **ParticleSystem2D + plist** 处理 2D 粒子。

- 重力 / 半径两种发射器
- 独立的 EmissionRate、PositionType、RotationIsDir
- 多发射器预览
- 导入 / 导出 Creator 可直接使用的 plist

## 启动

```bash
cd particle-editor
npm install
npm start
```

## 操作

- 在预览区拖动鼠标移动当前发射器
- 右侧面板切换模板、外观、运动、导入导出
- `Alt+C/M/T` 切换面板，`Alt+A` 添加发射器，`Alt+D` 复制
- 菜单或工具栏可打开 / 保存 plist，导出 PNG 贴图

导入 plist 时，发射器位置沿用当前预览坐标，与 Creator 使用节点位置的方式一致。

## 目录

- `electron/` 主进程与预加载脚本
- `src/` 编辑器界面、粒子引擎、plist 读写
- `src/assets/textures/` 内置粒子贴图
