# 本地账号配置和额度检查

主代理在派单前或状态变化后按需运行。程序只读指定文件，输出一行 JSON。无网络请求、无模型调用、无自动派单，不开后台服务。未接入实时额度接口。没有可信状态源就保留未知，勿让子代理为填表另开对话。

## 在本目录运行

需要 Node.js 18 或更高版本。离线包已附带依赖。从 Git 克隆后可用 `npm ci --ignore-scripts` 恢复锁定版本。

```powershell
node .\check.cjs --examples
node --test .\check.test.cjs
```

私有配置启用后，可显式指定两份 YAML 所在目录。只检查配置时运行第一条。若获准的本地采集程序已有完整快照，再使用第二条。示例的 300 秒是可接受的数据年龄示例，按项目调整。

```powershell
node .\check.cjs --config "$HOME\.agent-coordinator"
node .\check.cjs --config "$HOME\.agent-coordinator" --snapshot "$HOME\.agent-coordinator\quota.local.yaml" --max-age-sec 300
```

## 快照格式

以下数据为虚构示例，实际快照只保存在受控的仓库外目录。时间带时区。采集端须提供该槽位的所有适用窗口。窗口不全时省略整个槽位。不得放入原始日志、会话、密钥或账号标识。

```yaml
version: 1
slots:
  codex-a:
    observed_at: "2026-01-01T01:00:00Z"
    windows:
      - {remaining_pct: 42, reset_at: "2026-01-01T02:00:00Z"}
      - {remaining_pct: 18, reset_at: "2026-01-03T00:00:00Z"}
```

## 主代理如何使用结果

- 退出码 0 表示检查完成。配置或参数错误返回 2 并给出类别。检查失败时保留现场，不能沿用旧的放行结论。
- `fingerprint` 仅用于比较配置是否变化。槽位和排除模型的序号均从 1 开始，分别对应 accounts.yaml 的 slots 列表和该槽位的 models 列表。禁用槽位不输出，示例中的模型占位符不可派发。
- `unknown` 表示没有有效快照、记录过期、观测时间在未来、窗口已重置或数值无效。`exhausted` 表示至少一个有效窗口剩余为零。`observed` 只表示存在观测，`min_remaining_pct` 是窗口余量的最小值。
- 先核对实际账号身份、订阅、模型、运行状态与用户授权。工具只比较配置中的环境路径，不识别同一账号的不同登录目录，也不判断身份、任务占用或自动切换账号。
