import type { Hono } from 'hono';
import type { AppEnv } from '../context';
import type { PaiXiangPlugin } from './types';

const TEMPLATES = [
  {
    id: 'resource-share',
    name: '资源分享清单',
    fileName: '资源分享清单.md',
    content: `# 资源分享清单

> 通过 **派享（PaiXiang）** 整理与发布

## 1. 资料概览
- **适用对象**：团队成员 / 朋友协作
- **更新日期**：${new Date().toISOString().slice(0, 10)}

## 2. 精选链接
- [项目说明文档](https://github.com)
- 关键说明与使用注意事项可写在这里

## 3. 使用步骤
1. 下载对应版本压缩包或查看在线文档
2. 遇到问题随时反馈
`
  },
  {
    id: 'paijie-note-sync',
    name: '派捷笔记外链发布模板',
    fileName: '派捷笔记分享.md',
    content: `# 会议纪要 / 学习笔记

> 兼容 **派捷笔记（PaiJie Note）** \`.md\` 格式，拖入即可实时预览并一键发布为远程分享链接。

## 核心结论
- [x] 完成方案调研与架构选型
- [x] 免费部署到远程服务器
- [ ] 持续接入更多个人微应用

## 代码片段示例
\`\`\`bash
paixiang share ./my-note.md --public --expire 7d
\`\`\`
`
  }
];

export const mdLabPlugin: PaiXiangPlugin = {
  manifest: {
    id: 'md-lab',
    name: 'Markdown 快展',
    description: '实时排版预览 .md 文档（兼容派捷笔记导出文件），支持导出独立 HTML 或一键发布远程分享链接。',
    icon: 'file-text',
    category: '内置微应用',
    visibility: 'public',
    version: '0.1.0',
    appPath: '/apps/md-lab',
    apiBasePath: '/api/apps/md-lab'
  },

  mountApi(router: Hono<AppEnv>) {
    router.get('/templates', (c) => {
      return c.json({ items: TEMPLATES });
    });
  }
};
