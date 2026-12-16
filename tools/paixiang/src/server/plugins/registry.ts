import type { PluginManifest } from '../../shared/types';
import { mdLabPlugin } from './md-lab';
import { shortlinkPlugin } from './shortlink';
import type { PaiXiangPlugin } from './types';

/**
 * 内置微应用插件注册表：
 * 后续开发自己的 Web 工具或轻 API 服务时，只需在 src/server/plugins/ 下新建插件并加入此列表，
 * 前端门户卡片与 /api/apps/<id>/* 后端路由即可自动挂载，随派享一次部署上线。
 */
export const BUILT_IN_PLUGINS: readonly PaiXiangPlugin[] = [
  shortlinkPlugin,
  mdLabPlugin
];

export function getPluginManifests(): PluginManifest[] {
  return BUILT_IN_PLUGINS.map((plugin) => plugin.manifest);
}
