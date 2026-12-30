# Linux 无 GUI 部署

Linux 的 deb/rpm 包提供 `clash-verge-cli`，可以只运行内置 Mihomo
核心而不启动 Tauri、WebView、窗口或系统托盘。CLI 使用前台进程模型，适合由
systemd、supervisord 或容器运行时管理。

## 命令

```bash
# 检查配置
clash-verge-cli check --config /etc/clash-verge/config.yaml

# 前台运行
clash-verge-cli run --config /etc/clash-verge/config.yaml

# 查看内核版本
clash-verge-cli version
```

默认配置文件是 `/etc/clash-verge/config.yaml`，默认数据目录是配置文件所在目录。
以下选项可以覆盖默认值：

```text
-f, --config PATH
-d, --data-dir PATH
-c, --core PATH
```

也可以使用环境变量 `CLASH_VERGE_CONFIG`、`CLASH_VERGE_DATA_DIR` 和
`CLASH_VERGE_MIHOMO`。`--` 后面的参数会原样传给 Mihomo：

```bash
clash-verge-cli run \
  --config /etc/clash-verge/config.yaml \
  -- -ext-ctl 127.0.0.1:9090
```

CLI 不负责订阅下载、GUI 配置增强、桌面系统代理或 WebDAV。无 GUI 部署应直接使用
标准 Mihomo YAML，包括 `proxy-providers`、`rule-providers`、监听端口、DNS 和
TUN 配置。

## systemd

先创建配置目录并检查配置：

```bash
sudo install -d -m 0750 /etc/clash-verge
sudo install -m 0640 config.yaml /etc/clash-verge/config.yaml
sudo clash-verge-cli check --config /etc/clash-verge/config.yaml
```

创建 `/etc/systemd/system/clash-verge-headless.service`：

```ini
[Unit]
Description=Clash Verge headless Mihomo core
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/usr/bin/clash-verge-cli run --config /etc/clash-verge/config.yaml
ExecReload=/bin/kill -HUP $MAINPID
Restart=on-failure
RestartSec=3
LimitNOFILE=1048576

[Install]
WantedBy=multi-user.target
```

启用服务：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now clash-verge-headless
sudo systemctl status clash-verge-headless
journalctl -u clash-verge-headless -f
```

`run` 会用 `exec` 将 CLI 进程替换为 Mihomo，所以 systemd 可以直接向 Mihomo
发送 `SIGTERM` 和 `SIGHUP`，日志及退出码也不会经过中间守护进程。

如果启用 TUN，需要按部署环境为服务提供 `CAP_NET_ADMIN`、`/dev/net/tun` 和必要的
路由权限。对外开放 `external-controller` 时必须设置强 `secret` 并使用防火墙限制
访问来源。
