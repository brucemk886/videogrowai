# VideoGrow 的 Muse 视频代理

独立 Linux 主机运行 [muse2api](https://github.com/czg86389-hub/muse2api/tree/999a9561329ea47428e2f50b8704d8ece0bad809) 和 Caddy。Compose 从固定提交构建上游 MIT 项目，保留原仓库及其许可证。VideoGrow 仅调用视频接口。无需在 Worker 运行 Chromium。

## 启动

将专用域名的 DNS 指向安装了 Docker Compose v2 的主机。允许外部访问 TCP 80、443。不要开放 18610。将本目录复制到服务器，在目录中执行以下命令。首次创建 .env 时请替换示例域名。

```sh
umask 077
test -f .env || printf 'MUSE_DOMAIN=video.example.com\nMUSE2API_KEY=%s\n' "$(openssl rand -hex 32)" > .env
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose exec gateway caddy validate --config /etc/caddy/Caddyfile
```

在管理员电脑执行 `ssh -N -L 18610:127.0.0.1:18610 user@server`，访问 http://127.0.0.1:18610/admin，使用 .env 中的密钥登录，在代理后台配置并测试有权使用的 Muse 账号。账号信息留在代理主机。请勿把密钥放入 URL 或提交到 Git。

## 连接网站

在 Cloudflare 的 videogrow-studio Worker 配置以下服务端变量。本地服务使用同名进程环境变量。配置变更生效后刷新视频生成页。

| 名称 | 值 |
| --- | --- |
| MUSE_BASE_URL | https://video.example.com，替换为代理域名，不带 /v1 |
| MUSE_API_KEY | 作为 Secret 保存，与 MUSE2API_KEY 一致 |
| MUSE_SHARE_MOVIE | 默认仅管理员。设为 1 后全部有视频生成权限的用户共享此额度 |

## 验收和维护

运行 `sh check.sh`，检查管理页隔离、鉴权和查询通道，不产生生成费用。未通过时检查 DNS、TLS、容器状态和密钥。网站显示可提交只代表配置齐全。

在视频生成页选 Muse。先测试一条文生视频，再上传图片测试图生视频。页面每 15 秒查询任务，重新打开生成结果也能继续查询。时长和比例是提示要求。检查播放、下载与发布页预填。提交超时先核对后台，避免重复消耗额度。

Caddy 只开放创建视频、按编号查询和读取 MP4。成片链接供浏览器和 GeeLark 直接读取，持有链接的人无需登录即可下载，请勿生成敏感内容。代理数据卷 muse-data 保存账号与媒体，需限制主机访问、监控磁盘并定期备份。清理文件会导致历史链接失效，定时发布完成前应保留成片。停机用 `docker compose down`，保留数据卷。
