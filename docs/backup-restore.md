# 数据备份与恢复 / Backups and restore

数据库（Firestore，项目 `lke-plantation`）现在有三层保护：

| 保护 | 能做什么 | 保留多久 |
|---|---|---|
| 时间点恢复（PITR） | 读回过去 7 天内任何一分钟的数据 | 7 天 |
| 每天备份 | 整个数据库一份完整副本，每天自动做 | 每份 14 天 |
| 防删除保护 | 整个数据库不能被删掉 | 一直开着 |

- 开启方式：GitHub Actions 里的 **Backup setup** 工作流，手动运行，重复运行也安全。
- 每周一 GitHub Actions 的 **Backup watch** 会检查备份有没有正常做。出问题时这次运行会失败，GitHub 会发邮件通知。
- **不包括**工人上传的照片：照片在 Storage，不在数据库备份里。

## 出事了怎么办

**先停手。** 发现数据被误删或改错时，先不要再在 app 里补改，记下大概是什么时候出的错（马来西亚时间）。

### A. 只错了一部分（几棵树、几份工作）：用时间点恢复

适合出错不到 7 天的情况。可以把出错前那一分钟的记录读出来，只把那几份写回去，其他人的新数据不受影响。请 Claude 或开发人员做，需要：
1. 出错的大概时间；
2. 哪些资料错了（哪个园地、哪些树或哪份工作）。

做法（开发人员用）：用 Firestore 的 `readTime` 读出错前的文档，核对后再写回。

### B. 大面积出错：从每天备份恢复成一个新数据库

备份不能直接覆盖现在的数据库，只能恢复成**另一个新的数据库**，核对后再把需要的资料搬回去。

```bash
# 1. 看有哪些备份
gcloud firestore backups list --project lke-plantation
# 2. 恢复成新数据库（名称自取，例如 restore-1222）
gcloud firestore databases restore --project lke-plantation \
  --source-backup=projects/lke-plantation/locations/asia-southeast1/backups/<备份ID> \
  --destination-database=restore-1222
# 3. 核对完、资料搬回后，删除这个临时数据库（会一直收存储费）
gcloud firestore databases delete --database=restore-1222 --project lke-plantation
```

恢复需要几分钟到一小时，按数据量收一次费用（现在的数据量大约几毛钱）。

## 费用（估算，以账单为准）

现在数据只有几十 MB：14 份备份加 7 天时间点恢复，每月大约不到 RM1。
