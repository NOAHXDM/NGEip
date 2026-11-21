# 第十版路由來源對照

依據 0a31fb3a90b12736c6cfe85a86b51b811b68943b；預覽是Dialog，不新增路由。新增入口見 [Commit對照](commit-impact.md)。

# 路由與來源核對

依現有 app.routes.ts、evaluation.routes.ts 及各頁模板／元件檢視。

## /CodeLab

獨立路由，沒有掛在登入後 Layout 之下。

主頁與分支：[codelab-login](codelab-login.svg), [codelab-register](codelab-register.svg), [codelab-reset](codelab-reset.svg), [codelab-signed-in](codelab-signed-in.svg), [codelab-feedback](codelab-feedback.svg)

來源：

- src/app/codelab/codelab.component.html
- src/app/codelab/codelab.component.ts

## /Users

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[users](users.svg), [users-detail](users-detail.svg), [users-sort](users-sort.svg), [users-exited](users-exited.svg), [users-report](users-report.svg), [users-event](users-event.svg), [users-event-delete](users-event-delete.svg), [users-edit](users-edit.svg)

來源：

- src/app/user-list/user-list.component.html
- src/app/user-list/user-list.component.ts
- src/app/user-profile/user-profile.component.html

## /SystemConfig

authGuard＋adminGuard（v10 稿當時僅有登入保護，後續已補上 adminGuard，Firestore rules 亦限制僅管理員可寫入）。

主頁與分支：[system-config](system-config.svg), [system-validation](system-validation.svg)

來源：

- src/app/system-config/system-config.component.html
- src/app/system-config/system-config.component.ts

## /MyProfile

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[profile](profile.svg), [profile-advanced](profile-advanced.svg), [profile-remote](profile-remote.svg), [profile-avatar](profile-avatar.svg), [profile-leave](profile-leave.svg), [profile-settle](profile-settle.svg), [profile-limits](profile-limits.svg), [profile-notifications-default](profile-notifications-default.svg), [profile-notifications-enabled](profile-notifications-enabled.svg), [profile-notifications-denied](profile-notifications-denied.svg), [profile-notifications-unsupported](profile-notifications-unsupported.svg), [profile-eligibility](profile-eligibility.svg), [profile-role](profile-role.svg), [profile-validation](profile-validation.svg), [profile-notifications-paused](profile-notifications-paused.svg), [profile-no-start-date](profile-no-start-date.svg)

來源：

- src/app/user-profile/user-profile.component.html
- src/app/user-profile/user-profile.component.ts
- src/app/services/subsidy-limit.service.ts

## /Subsidy/List

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[subsidy-list-all](subsidy-list-all.svg), [subsidy-list-mine](subsidy-list-mine.svg), [subsidy-list-pending](subsidy-list-pending.svg), [subsidy-list-outstanding](subsidy-list-outstanding.svg), [subsidy-filter](subsidy-filter.svg), [subsidy-actions](subsidy-actions.svg), [subsidy-form-laptop](subsidy-form-laptop.svg), [subsidy-form-health](subsidy-form-health.svg), [subsidy-form-training](subsidy-form-training.svg), [subsidy-form-ai](subsidy-form-ai.svg), [subsidy-form-travel](subsidy-form-travel.svg), [subsidy-types](subsidy-types.svg), [subsidy-approve](subsidy-approve.svg), [subsidy-reject](subsidy-reject.svg), [subsidy-history](subsidy-history.svg), [subsidy-installments](subsidy-installments.svg), [subsidy-installment-custom](subsidy-installment-custom.svg), [subsidy-installment-done](subsidy-installment-done.svg), [subsidy-quarter](subsidy-quarter.svg), [subsidy-validation](subsidy-validation.svg), [subsidy-edit](subsidy-edit.svg)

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

主頁與分支：[subsidy-stats-0](subsidy-stats-0.svg), [subsidy-stats-1](subsidy-stats-1.svg), [ranking-laptop](ranking-laptop.svg), [ranking-health](ranking-health.svg), [ranking-training](ranking-training.svg), [ranking-ai](ranking-ai.svg), [ranking-travel](ranking-travel.svg), [ranking-meal](ranking-meal.svg), [subsidy-system-details](subsidy-system-details.svg)

來源：

- src/app/subsidy/subsidy-stats/subsidy-stats.component.html
- src/app/subsidy/subsidy-ranking-dialog/subsidy-ranking-dialog.component.html

## /Subsidy/Meals

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[meals](meals.svg), [meals-filter](meals-filter.svg), [meals-detail](meals-detail.svg), [meals-form](meals-form.svg), [meals-import-limited](meals-import-limited.svg), [meals-import-unlimited](meals-import-unlimited.svg), [meals-import-result](meals-import-result.svg), [meals-import-no-match](meals-import-no-match.svg), [meals-actions](meals-actions.svg), [meals-added](meals-added.svg), [meals-empty-form](meals-empty-form.svg)

來源：

- src/app/subsidy/meal-subsidy/meal-list/meal-list.component.html
- src/app/subsidy/meal-subsidy/meal-daily-form/meal-daily-form.component.html
- src/app/subsidy/meal-subsidy/meal-daily-form/meal-daily-form.component.ts

## /Subsidy/Meals/MyStats

沿用登入保護；頁內操作再依原條件顯示。

使用者指定 `/Subsidy/MyStats`；目前不存在，本版映射至這個既有路由。

主頁與分支：[meal-my-stats](meal-my-stats.svg), [meal-month](meal-month.svg)

來源：

- src/app/subsidy/meal-subsidy/user-meal-stats/user-meal-stats.component.html
- src/app/subsidy/meal-subsidy/month-details-dialog/month-details-dialog.component.html

## /evaluation/tasks

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[tasks-0](tasks-0.svg), [tasks-1](tasks-1.svg)

來源：

- src/app/evaluation/pages/evaluation-tasks/evaluation-tasks.component.ts

## /evaluation/tasks/:assignmentId/form

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[evaluation-form](evaluation-form.svg), [evaluation-questions-3](evaluation-questions-3.svg), [evaluation-questions-5](evaluation-questions-5.svg), [evaluation-questions-7](evaluation-questions-7.svg), [evaluation-questions-9](evaluation-questions-9.svg), [evaluation-extreme](evaluation-extreme.svg), [evaluation-comment](evaluation-comment.svg), [evaluation-readonly](evaluation-readonly.svg), [evaluation-expired](evaluation-expired.svg), [evaluation-edit-submitted](evaluation-edit-submitted.svg), [evaluation-comment-invalid](evaluation-comment-invalid.svg)

來源：

- src/app/evaluation/pages/evaluation-form/evaluation-form.component.ts
- src/app/evaluation/components/evaluation-form-questions/evaluation-form-questions.component.ts

## /evaluation/my-report

沿用登入保護；頁內操作再依原條件顯示。

主頁與分支：[my-report](my-report.svg), [report-feedback](report-feedback.svg), [report-raw](report-raw.svg), [report-trend](report-trend.svg), [report-timeline](report-timeline.svg), [report-raw-missing](report-raw-missing.svg), [report-final](report-final.svg)

來源：

- src/app/evaluation/pages/attribute-report/attribute-report.component.ts
- src/app/journey-timeline/components/user-journey-timeline.component.html

## /evaluation/admin/cycles

authGuard＋adminGuard。

主頁與分支：[cycles](cycles.svg), [cycle-new](cycle-new.svg), [cycle-deadline](cycle-deadline.svg), [assignments](assignments.svg), [assignment-add](assignment-add.svg), [assignment-random](assignment-random.svg), [assignment-preview](assignment-preview.svg), [assignment-delete](assignment-delete.svg), [assignments-locked](assignments-locked.svg), [cycles-actions](cycles-actions.svg), [cycles-closed](cycles-closed.svg), [cycle-type](cycle-type.svg), [assignment-evaluators](assignment-evaluators.svg)

來源：

- src/app/evaluation/pages/evaluation-cycles-admin/evaluation-cycles-admin.component.ts
- src/app/evaluation/pages/evaluation-cycles-admin/assignment-management-dialog.component.ts

## /evaluation/admin/overview

authGuard＋adminGuard。

主頁與分支：[overview](overview.svg), [overview-ranking](overview-ranking.svg), [overview-detail](overview-detail.svg), [overview-operations](overview-operations.svg), [overview-confirm-raw](overview-confirm-raw.svg), [overview-confirm-archetype](overview-confirm-archetype.svg), [overview-confirm-person](overview-confirm-person.svg), [overview-confirm-publish](overview-confirm-publish.svg), [overview-sort](overview-sort.svg)

來源：

- src/app/evaluation/pages/evaluation-overview-admin/evaluation-overview-admin.component.ts
