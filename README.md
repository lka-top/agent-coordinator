# Agent Coordinator

面向多账号、多模型开发的中文主代理规则与本地检查工具。主代理负责授权、派单、会话交接和验收，工作代理按任务范围执行。固定程序负责重复检查，减少为查询状态而发生的模型调用。

**当前版本 V3.2** · [主代理规则](Agent.md) · [配置与调度示例](examples/coordinator-guide.md) · [检查工具](quota-check/README.md)

## 如何使用

1. 在目标项目中复制 [Agent.md](Agent.md)，填写第 0 节的项目名称、仓库路径、构建与测试命令。要使用文档中的相对链接，一并保留 `examples/` 和 `quota-check/`。
2. 在主代理启动指令中明确指定读取 `Agent.md`。工作代理只接收对应角色的任务单、必要规则和文件范围。首次接入时按第 3 节初始化目标项目的任务表与决策记录。
3. 默认保持 `PRIVATE_CONFIG: false`。需要本地调度配置时，按[配置附录](examples/coordinator-guide.md)将示例复制到仓库外的 `~/.agent-coordinator/`，核实实际账号与模型后再启用。示例中的 6 个槽位全部关闭。

## 验证工具

只阅读规则无需安装依赖。使用检查工具需 Node.js 18 或更高版本。从 Git 克隆后在项目根目录执行以下命令。已包含运行依赖的离线包可跳过第一行。

```sh
npm ci --prefix quota-check --ignore-scripts
node quota-check/check.cjs --examples
node --test quota-check/check.test.cjs
```

示例检查应显示 `total: 6` 和 `enabled: 0`。检查工具也可读取已有的脱敏额度快照，缺少可信数据时返回 `unknown`。工具不会登录账号、联网获取额度、启动代理或常驻后台。

## 一次任务如何交接

以登录接口和页面联调为例。主代理先记录接口契约，界面和服务端可据此分别开发。联调任务等真实接口版本可用后再启动。如果工作会话中断，先核实旧代理已停止写入，保留基线、未提交改动和验证记录，再决定复用会话或按授权交接。

| 文件 | 用途 |
| --- | --- |
| [Agent.md](Agent.md) | 角色权限、任务依赖、账号调度、验收和发布规则 |
| [examples/accounts.yaml](examples/accounts.yaml) | 虚构槽位、环境和并发上限 |
| [examples/models.yaml](examples/models.yaml) | 模型别名、能力与难度映射 |
| [examples/coordinator-guide.md](examples/coordinator-guide.md) | 任务记录、调度案例与维护自检 |
| [quota-check/](quota-check/) | 本地只读检查工具、测试和依赖锁文件 |

## 隐私与边界

本仓库保存可复用模板。真实配置、额度快照、会话引用、凭证、业务代码和项目运行日志应保留在各自受控环境。调度规则由主代理和获准的运行环境落实。仅复制文档不会自动开启调度或监控。
