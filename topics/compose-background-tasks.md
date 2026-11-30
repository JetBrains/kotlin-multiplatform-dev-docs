[//]: # (title: Schedule and manage background tasks in Compose Multiplatform)

An app may need to synchronize data, upload files, or perform other work when users aren't actively interacting with
it. The APIs available for scheduling this work differ by platform:

* Android provides [WorkManager](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started),
  as well as specialized APIs for exact alarms and foreground services.
* iOS provides the [Background Tasks framework](https://developer.apple.com/documentation/backgroundtasks) for
  refresh and processing work.
* Desktop apps can use JVM APIs such as
  [`ScheduledExecutorService`](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ScheduledExecutorService.html)
  for work in the app process, or integrate with operating-system services when work needs to continue after the
  app exits.
* Web apps can use
  [Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API),
  [Service Workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API), or browser APIs such as
  [Background Sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API).
  Availability and execution behavior depend on the browser.

On mobile platforms, the operating system determines when background work can run based on factors such as
battery state, network availability, and system resource limits. Therefore, treat the scheduled time as the earliest
possible start time rather than an exact execution time.

Compose Multiplatform doesn't provide a common background-task API. For Android and iOS, the
[KMP WorkManager](https://github.com/brewkits/kmpworkmanager) community library offers a common API for scheduling background work.

## Use KMP WorkManager on Android and iOS

KMP WorkManager provides a shared API on top of Android WorkManager and iOS `BGTaskScheduler`. It lets you manage
background work without implementing the scheduling logic separately on each platform.

The library currently supports Android and iOS only. Supported platform versions, setup requirements, and APIs can
change, so check the library's
[installation and platform setup guide](https://github.com/brewkits/kmpworkmanager/blob/main/docs/platform-setup.md)
before using it.

You can implement background logic in your `commonMain` code, but define workers in the corresponding `androidMain`
and `iosMain` files. In this example, `scheduleSync()` schedules a registered `SyncWorker` to run when a network
connection is available. Launch it from a coroutine scope in your app:

```kotlin
suspend fun scheduleSync() {
    val workManager = KmpWorkManager.getInstance()
    val scheduler = workManager.backgroundTaskScheduler

    val result = scheduler.enqueue(
        id = "sync-pending-changes",
        trigger = TaskTrigger.OneTime(initialDelayMs = 0),
        workerClassName = "SyncWorker",
        constraints = Constraints(
            requiresNetwork = true,
        ),
        policy = ExistingPolicy.KEEP,
    )

    if (result == ScheduleResult.ACCEPTED) {
        println("Sync scheduled")
    }
}
```

With `ExistingPolicy.KEEP`, reusing the same `id` prevents the scheduler from adding another instance of the task.
To cancel the task, call `cancel()` with the same `id`:

```kotlin
fun cancelSync() {
    val workManager = KmpWorkManager.getInstance()
    val scheduler = workManager.backgroundTaskScheduler
    scheduler.cancel("sync-pending-changes")
}
```

KMP WorkManager also supports periodic work, execution constraints, retries, task state observation, task chains,
and group cancellation. For worker registration and scheduling options, see the library's
[quick start](https://github.com/brewkits/kmpworkmanager/blob/main/docs/quickstart.md).

Both Android and iOS impose execution limits. See the library's
[constraints and triggers guide](https://github.com/brewkits/kmpworkmanager/blob/main/docs/constraints-triggers.md)
for platform differences, as well as the
[iOS best practices](https://github.com/brewkits/kmpworkmanager/blob/main/docs/ios-best-practices.md) and the
[troubleshooting guide](https://github.com/brewkits/kmpworkmanager/blob/main/docs/TROUBLESHOOTING.md).

## What's next

* Learn how to [add dependencies on multiplatform libraries](multiplatform-add-dependencies.md).
