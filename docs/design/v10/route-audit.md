# 第十版路由來源對照

依據 0a31fb3a90b12736c6cfe85a86b51b811b68943b；預覽是Dialog，不新增路由。新增入口見 [Commit對照](commit-impact.md)。

# 路由與來源核對

依現有 app.routes.ts、evaluation.routes.ts 及各頁模板／元件檢視。

## /CodeLab

獨立路由，沒有掛在登入後 Layout 之下。

主頁與分支：[codelab-login](codelab-login.png), [codelab-register](codelab-register.png), [codelab-reset](codelab-reset.png), [codelab-signed-in](codelab-signed-in.png), [codelab-feedback](codelab-feedback.png)

來源：

- src/app/codelab/codelab.component.html
- src/app/codelab/codelab.component.ts

## /Users

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[users](users.png), [users-detail](users-detail.png), [users-sort](users-sort.png), [users-exited](users-exited.png), [users-report](users-report.png), [users-event](users-event.png), [users-event-delete](users-event-delete.png), [users-edit](users-edit.png)

來源：

- src/app/user-list/user-list.component.html
- src/app/user-list/user-list.component.ts
- src/app/user-profile/user-profile.component.html

## /SystemConfig

沿用登入保護；頁內操作再依原條件顯示。

注意：系統菜單管理員可見不等於路由有adminGuard；本版不改這項現況。

主頁與分支：[system-config](system-config.png), [system-validation](system-validation.png)

來源：

- src/app/system-config/system-config.component.html
- src/app/system-config/system-config.component.ts

## /MyProfile

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[profile](profile.png), [profile-advanced](profile-advanced.png), [profile-remote](profile-remote.png), [profile-avatar](profile-avatar.png), [profile-leave](profile-leave.png), [profile-settle](profile-settle.png), [profile-limits](profile-limits.png), [profile-notifications-default](profile-notifications-default.png), [profile-notifications-enabled](profile-notifications-enabled.png), [profile-notifications-denied](profile-notifications-denied.png), [profile-notifications-unsupported](profile-notifications-unsupported.png), [profile-eligibility](profile-eligibility.png), [profile-role](profile-role.png), [profile-validation](profile-validation.png), [profile-notifications-paused](profile-notifications-paused.png), [profile-no-start-date](profile-no-start-date.png)

來源：

- src/app/user-profile/user-profile.component.html
- src/app/user-profile/user-profile.component.ts
- src/app/services/subsidy-limit.service.ts

## /Subsidy/List

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[subsidy-list-all](subsidy-list-all.png), [subsidy-list-mine](subsidy-list-mine.png), [subsidy-list-pending](subsidy-list-pending.png), [subsidy-list-outstanding](subsidy-list-outstanding.png), [subsidy-filter](subsidy-filter.png), [subsidy-actions](subsidy-actions.png), [subsidy-form-laptop](subsidy-form-laptop.png), [subsidy-form-health](subsidy-form-health.png), [subsidy-form-training](subsidy-form-training.png), [subsidy-form-ai](subsidy-form-ai.png), [subsidy-form-travel](subsidy-form-travel.png), [subsidy-types](subsidy-types.png), [subsidy-approve](subsidy-approve.png), [subsidy-reject](subsidy-reject.png), [subsidy-history](subsidy-history.png), [subsidy-installments](subsidy-installments.png), [subsidy-installment-custom](subsidy-installment-custom.png), [subsidy-installment-done](subsidy-installment-done.png), [subsidy-quarter](subsidy-quarter.png), [subsidy-validation](subsidy-validation.png), [subsidy-edit](subsidy-edit.png)

來源：

- src/app/subsidy/subsidy-list/subsidy-list.component.html
- src/app/subsidy/subsidy-application/subsidy-application.component.ts
- src/app/subsidy/subsidy-application/subsidy-application.component.html
- src/app/subsidy/subsidy-status-change/subsidy-status-change.component.html
- src/app/subsidy/laptop-installment-dialog/laptop-installment-dialog.component.ts
- src/app/subsidy/laptop-installment-dialog/laptop-installment-dialog.component.html
- src/app/subsidy/subsidy-history/subsidy-history.component.html

## /Subsidy/Stats

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[subsidy-stats-0](subsidy-stats-0.png), [subsidy-stats-1](subsidy-stats-1.png), [ranking-laptop](ranking-laptop.png), [ranking-health](ranking-health.png), [ranking-training](ranking-training.png), [ranking-ai](ranking-ai.png), [ranking-travel](ranking-travel.png), [ranking-meal](ranking-meal.png), [subsidy-system-details](subsidy-system-details.png)

來源：

- src/app/subsidy/subsidy-stats/subsidy-stats.component.html
- src/app/subsidy/subsidy-ranking-dialog/subsidy-ranking-dialog.component.html

## /Subsidy/Meals

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[meals](meals.png), [meals-filter](meals-filter.png), [meals-detail](meals-detail.png), [meals-form](meals-form.png), [meals-import-limited](meals-import-limited.png), [meals-import-unlimited](meals-import-unlimited.png), [meals-import-result](meals-import-result.png), [meals-import-no-match](meals-import-no-match.png), [meals-actions](meals-actions.png), [meals-added](meals-added.png), [meals-empty-form](meals-empty-form.png)

來源：

- src/app/subsidy/meal-subsidy/meal-list/meal-list.component.html
- src/app/subsidy/meal-subsidy/meal-daily-form/meal-daily-form.component.html
- src/app/subsidy/meal-subsidy/meal-daily-form/meal-daily-form.component.ts

## /Subsidy/Meals/MyStats

沿用登入保護；頁內操作再依原條件顯示。

使用者指定 `/Subsidy/MyStats`；目前不存在，本版映射至這個既有路由。

主頁與分支：[meal-my-stats](meal-my-stats.png), [meal-month](meal-month.png)

來源：

- src/app/subsidy/meal-subsidy/user-meal-stats/user-meal-stats.component.html
- src/app/subsidy/meal-subsidy/month-details-dialog/month-details-dialog.component.html

## /evaluation/tasks

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[tasks-0](tasks-0.png), [tasks-1](tasks-1.png)

來源：

- src/app/evaluation/pages/evaluation-tasks/evaluation-tasks.component.ts

## /evaluation/tasks/:assignmentId/form

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[evaluation-form](evaluation-form.png), [evaluation-questions-3](evaluation-questions-3.png), [evaluation-questions-5](evaluation-questions-5.png), [evaluation-questions-7](evaluation-questions-7.png), [evaluation-questions-9](evaluation-questions-9.png), [evaluation-extreme](evaluation-extreme.png), [evaluation-comment](evaluation-comment.png), [evaluation-readonly](evaluation-readonly.png), [evaluation-expired](evaluation-expired.png), [evaluation-edit-submitted](evaluation-edit-submitted.png), [evaluation-comment-invalid](evaluation-comment-invalid.png)

來源：

- src/app/evaluation/pages/evaluation-form/evaluation-form.component.ts
- src/app/evaluation/components/evaluation-form-questions/evaluation-form-questions.component.ts

## /evaluation/my-report

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[my-report](my-report.png), [report-feedback](report-feedback.png), [report-raw](report-raw.png), [report-trend](report-trend.png), [report-timeline](report-timeline.png), [report-raw-missing](report-raw-missing.png), [report-final](report-final.png)

來源：

- src/app/evaluation/pages/attribute-report/attribute-report.component.ts
- src/app/journey-timeline/components/user-journey-timeline.component.html

## /evaluation/admin/cycles

authGuard＋adminGuard。

主頁與分支：[cycles](cycles.png), [cycle-new](cycle-new.png), [cycle-deadline](cycle-deadline.png), [assignments](assignments.png), [assignment-add](assignment-add.png), [assignment-random](assignment-random.png), [assignment-preview](assignment-preview.png), [assignment-delete](assignment-delete.png), [assignments-locked](assignments-locked.png), [cycles-actions](cycles-actions.png), [cycles-closed](cycles-closed.png), [cycle-type](cycle-type.png), [assignment-evaluators](assignment-evaluators.png)

來源：

- src/app/evaluation/pages/evaluation-cycles-admin/evaluation-cycles-admin.component.ts
- src/app/evaluation/pages/evaluation-cycles-admin/assignment-management-dialog.component.ts

## /evaluation/admin/overview

authGuard＋adminGuard。

主頁與分支：[overview](overview.png), [overview-ranking](overview-ranking.png), [overview-detail](overview-detail.png), [overview-operations](overview-operations.png), [overview-confirm-raw](overview-confirm-raw.png), [overview-confirm-archetype](overview-confirm-archetype.png), [overview-confirm-person](overview-confirm-person.png), [overview-confirm-publish](overview-confirm-publish.png), [overview-sort](overview-sort.png)

來源：

- src/app/evaluation/pages/evaluation-overview-admin/evaluation-overview-admin.component.ts
