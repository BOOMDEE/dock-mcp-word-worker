# Dock MCP Word Worker

Dock 五 Worker 共享解析池的一员。主 Worker 和四个 parser Worker 都能解析来自**同一个** Dock 文件的签名分片；仓库名称表示历史来源，不是文件格式或文件任务的独占分派。

- 对 PDF，分片是逻辑页范围；每个 Worker 只从 Dock 拉取 PDF.js 需要的字节 Range，并验证 `If-Match`、强 ETag 与 `Content-Range`。
- 对现代 Office，分片是完整 XML ZIP entry；不会把有状态的 DEFLATE 压缩流按任意字节拆开。
- PDF/Office 源文件最多 500 MiB；选中 Office XML 展开总量最多 500 MiB；返回正文最多 128 KiB。
- `/shard` 通过本 Worker 的 `workers.dev` 主机提供，并要求短时 HMAC 签名。五个 Worker 必须配置相同的 `SHARD_HMAC_SECRET`；部署流程负责注入，密钥不得写入仓库。
- 不支持 ZIP64 和加密 ZIP。DOCX 通常只有一个 `word/document.xml` DEFLATE entry，必须由一个分片完整处理。
- CPU 设置保持不变；并发 Worker 不会提高任何一次 Worker 执行的 CPU 上限。

运行 `npm test` 执行签名 PDF/ZIP 分片与访问控制测试。主项目：https://github.com/BOOMDEE/Dock。
