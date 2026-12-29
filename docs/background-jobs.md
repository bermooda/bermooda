# Background jobs

Work that does not belong in a request runs in two places, both inside the server process (`server.js`):

- **The queue** (LiteQuu, `#/libs/queue.server.js`) runs a job as soon as it is added, and retries it when it fails: emails, domain events, webhook deliveries, exports. Its jobs are in a SQLite file, `QUEUE_DATABASE_PATH`.
- **The scheduler** (`app/core/scheduler/`) runs recurring jobs. No cron entry or extra process is needed.

## Scheduled jobs

| Job                        | Every      | What it does                                                          |
| -------------------------- | ---------- | --------------------------------------------------------------------- |
| `abandoned-cart-reminders` | 15 minutes | Queues the reminder emails that are due                               |
| `scheduled-exports`        | 5 minutes  | Queues the [scheduled exports](api.md#scheduled-exports) that are due |
| `expired-carts`            | day        | [Deletes old data](#what-is-deleted-and-when)                         |
| `expired-auth-rows`        | day        | [Deletes old data](#what-is-deleted-and-when)                         |
| `old-webhook-payloads`     | day        | [Deletes old data](#what-is-deleted-and-when)                         |
| `old-export-files`         | day        | [Deletes old data](#what-is-deleted-and-when)                         |
| `completed-queue-jobs`     | day        | Removes finished jobs from the queue file                             |

- **Several processes** can share one database. Before a job runs, a process claims it by moving `nextRunAt` in its `JobSchedule` row forward; only one can. `completed-queue-jobs` works on a local file and runs in every process.
- **After downtime** a job that is overdue runs once, not once per interval it missed.
- **A failure** is logged and sent to the [alert provider](../.cursor/rules/alerting.mdc). The job runs again after its interval.

To add a job, add an entry to `app/core/scheduler/jobs.server.js`: a unique `name`, `everyMs` and `run`. `run` must be safe to repeat. Keep long work, and work that needs a retry soon after a failure, in a queue job that `run` adds. Jobs that are due together run side by side.

Subscriptions are not billed or renewed by any job: a subscription is a record, and charging for it is up to the shop.

## What is deleted, and when

| Data                                                   | When                                                                                                                                                          | What stays              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Carts, with their lines and reminder history           | 30 days without a change, once past `expiresAt`. With a checkout that was started but never completed: a year after the last change to it, with that checkout | Carts that were ordered |
| Admin and customer sessions, verification codes        | A day after they expire                                                                                                                                       | —                       |
| Body of payment webhooks (`WebhookEvent.payload`)      | 90 days after they arrived, if processed                                                                                                                      | The event and its id    |
| CSV of scheduled export runs (`ExportRun.fileContent`) | 90 days after the run                                                                                                                                         | The run and its figures |
| Finished jobs in the queue file                        | About 7 days                                                                                                                                                  | Jobs that failed        |

Orders, customers, completed checkouts and the audit log are never deleted by a job. The reports count abandoned checkouts, so conversion figures for a period more than a year ago leave out the deleted ones.

The times are constants next to the code: `app/core/retention/index.server.js`, `app/core/cart/index.server.js` and `app/libs/queue/client.server.js`.

## Domain events

`queueEmit(event, payload)` adds a `domain_event` job, which calls the event's handlers (core subscribers and plugin hooks) in parallel and is done when they are. A handler that throws, or is still running after 30 seconds, is logged and alerted on. The event is not retried, because that would repeat the handlers that succeeded.

## Shutdown

On `SIGTERM` or `SIGINT` the server stops taking connections and starting jobs. It exits when the requests in flight are answered (at most 10 seconds) and the running jobs are done (at most 30 seconds). Jobs that had not started stay in the queue file and run at the next start, so keep `QUEUE_DATABASE_PATH` on a disk that survives a deploy. A second signal stops the wait.

Give the process at least 30 seconds before your platform kills it (`docker stop --time 30`, `terminationGracePeriodSeconds: 30` on Kubernetes). A job that is killed while it runs is not run again.
