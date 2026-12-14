[//]: # (title: Recommended Kotlin Multiplatform project structure)
<show-structure for="chapter,procedure" depth="3"/>

The overviews of [basic](multiplatform-discover-project.md) and [advanced](multiplatform-advanced-project-structure.md)
project structure concepts should give you an understanding of source sets and dependency management.
What about modules which organize the source sets and rely on the dependencies?

> The article talks specifically about KMP projects.
> For a general understanding of modularization decision-making, see the [Android introduction to modularization](https://developer.android.com/topic/modularization).

## Optimal module structure

The optimal module structure can vary depending on your goals and necessary targets.
You can compare projects created by the Kotlin Multiplatform IDE wizard with different sets of targets
to see how we organize projects by default.

The general approach can be outlined as follows:
* The entry points for your apps should be contained in separate modules, each of which depends on necessary shared code modules.
* The shared code is generally divided into business logic and UI, and the strategy is to avoid unnecessary dependencies:
  * If all of your apps produced by the KMP project are using shared UI code as well as shared business logic,
    a single `shared` module for all of your shared code can be sufficient.
  * If the UI for any one of your apps is written using native code (for example, you implemented the iOS UI in pure Swift),
    it makes sense to separate UI code from business logic to avoid Compose Multiplatform dependencies where they are not needed.
    So you can have a `sharedLogic` and a `sharedUI` module and add them as dependencies to entry point modules as needed.
* If your project includes server code which should share logic with client apps, the recommended way to structure it is:
  * An `app` folder with entry point modules and client common code modules organized as described above.
  * A `server` module with the server-specific code.
  * A `core` module for code shared between the server and clients, such as models and validation.

If your project uses an older structure, with app entry points and shared code contained in a single module,
you can follow the guides below to extract the entry points into separate modules.

> With the default settings in Android Gradle plugin (AGP) 9, the Android application and the
> multiplatform library must be separate Gradle modules.
> 
{style="note"}

## Creating separate modules for app entry points

In this tutorial, you'll move the Android, desktop, and web entry points out of `composeApp`.
Each app will depend on a shared library that contains the time zone picker and its flag images.
The iOS app will continue to use an Xcode project.

### Choose your starting point

If your Android app already has its own module and the shared module uses the Android-KMP library plugin,
skip to the [desktop app](#desktop-jvm-app). You can also start there with the
[android-app-extracted](https://github.com/kotlin-hands-on/get-started-with-cm/tree/android-app-extracted) branch.

To practice extracting the Android entry point, clone the
[old-project-structure-agp-9](https://github.com/kotlin-hands-on/get-started-with-cm/tree/old-project-structure-agp-9)
branch. It uses Android Gradle plugin (AGP) 9.0.1 but still has a single Gradle module, `composeApp`.

```bash
git clone --branch old-project-structure-agp-9 --single-branch https://github.com/kotlin-hands-on/get-started-with-cm.git
cd get-started-with-cm
```

Use JDK 21 and install Android SDK Platform 36.
Run the Gradle commands below from the project root. On Windows, use `gradlew.bat` instead of `./gradlew`.
Check that the original app builds with `./gradlew :composeApp:assembleDebug`.

<!-- These opt-outs are specific to the legacy sample. The shared extraction steps use AGP 9 defaults. -->
The sample temporarily disables built-in Kotlin and the new Android DSL so that the Android app and shared
code can coexist in `composeApp`. You may see deprecation warnings when you build it.
Remove both lines from `gradle.properties` before extracting the Android app:

```properties
android.builtInKotlin=false
android.newDsl=false
```

Don't sync or build again until you've configured both modules below.

<include from="multiplatform-project-agp-9-migration.md" element-id="android-app"/>

### Desktop JVM app {id="desktop-jvm-app"}

<!-- Keep the JVM target in the library. The desktop app needs a JVM variant of the shared code. -->
1. Add `include(":desktopApp")` to `settings.gradle.kts` and create a `desktopApp` directory at the project root.
2. In `gradle/libs.versions.toml`, add this entry to `[plugins]`:

    ```toml
    kotlinJvm = { id = "org.jetbrains.kotlin.jvm", version.ref = "kotlin" }
    ```

3. In the root `build.gradle.kts`, add `alias(libs.plugins.kotlinJvm) apply false` to `plugins {}`.
4. Create `desktopApp/build.gradle.kts` with the following content:

    ```kotlin
    import org.jetbrains.compose.desktop.application.dsl.TargetFormat

    plugins {
        alias(libs.plugins.kotlinJvm)
        alias(libs.plugins.composeMultiplatform)
        alias(libs.plugins.composeCompiler)
    }

    dependencies {
        implementation(projects.composeApp)
        implementation(compose.desktop.currentOs)
        implementation(libs.kotlinx.coroutinesSwing)
    }
    ```

5. Move the entire `compose.desktop {}` block from `composeApp/build.gradle.kts` to the end of
   `desktopApp/build.gradle.kts`. Keep `mainClass = "compose.project.demo.composedemo.MainKt"`.
6. In `composeApp/build.gradle.kts`, remove the `TargetFormat` import and `jvmMain.dependencies {}`.
   Keep `jvm()` so the library still builds for desktop.
7. Move `composeApp/src/jvmMain` to `desktopApp/src/main`. The entry point is now under `desktopApp/src/main/kotlin`.
8. Run `./gradlew :desktopApp:run`. In **Local Time App**, select a country and check its local time.
   Close the window to stop the app.

### Web app

<!-- Both web targets need the UI library. Only the executable needs the time zone database and the HTML page. -->
1. Add `include(":webApp")` to `settings.gradle.kts` and create a `webApp` directory at the project root.
2. Create `webApp/build.gradle.kts`:

    ```kotlin
    import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl

    plugins {
        alias(libs.plugins.kotlinMultiplatform)
        alias(libs.plugins.composeMultiplatform)
        alias(libs.plugins.composeCompiler)
    }

    kotlin {
        js {
            browser()
            binaries.executable()
        }
        @OptIn(ExperimentalWasmDsl::class)
        wasmJs {
            browser()
            binaries.executable()
        }
        sourceSets {
            webMain.dependencies {
                implementation(projects.composeApp)
                implementation(libs.compose.ui)
                implementation(libs.compose.runtime)
                implementation(npm("@js-joda/timezone", "2.22.0"))
            }
        }
    }
    ```

3. In `composeApp/build.gradle.kts`, remove both `binaries.executable()` calls and the
   `webMain.dependencies {}` block. Keep the `js` and `wasmJs` targets with their `browser()` calls.
4. Move `composeApp/src/webMain` to `webApp/src/webMain`, including both `kotlin` and `resources`.
5. In `webApp/src/webMain/resources/index.html`, change the script's `src` from `composeApp.js` to `webApp.js`.
6. Update the sample's Yarn lockfiles for the new module layout:

    ```bash
    ./gradlew kotlinUpgradeYarnLock kotlinWasmUpgradeYarnLock
    ```

7. Run `./gradlew :webApp:wasmJsBrowserDevelopmentRun`. Select a country in the browser and check its time.
   Stop the server with **Ctrl+C**, then repeat with `./gradlew :webApp:jsBrowserDevelopmentRun`.

### Configure the shared module

<!-- Reuse the migrated library instead of applying the Android-KMP plugin a second time. -->
Now that `composeApp` no longer launches an app, rename it to `shared`:

1. Rename the `composeApp` directory to `shared` and replace `include(":composeApp")` with
   `include(":shared")` in `settings.gradle.kts`.
2. In the build scripts for `androidApp`, `desktopApp`, and `webApp`, change `projects.composeApp` to `projects.shared`.
3. In `shared/src/commonMain/kotlin/compose/project/demo/composedemo/App.kt`, replace
   `composedemo.composeapp.generated.resources` with `composedemo.shared.generated.resources`
   in all six imports. The generated resource package depends on the module name, not the Android namespace.
4. Keep the Android configuration, preview dependencies, and iOS framework settings in `shared/build.gradle.kts`.
   Run `./gradlew :androidApp:installDebug` with an emulator running and check that the country flags appear.

### Update the iOS integration {id="update-the-ios-integration"}

<!-- The framework name is independent of the Gradle project path. Update the search paths for both build configurations. -->
On macOS with Xcode installed, point the iOS app at the renamed module:

1. Open `iosApp/iosApp.xcodeproj` in Xcode. Select the `iosApp` target.
2. In **Build Phases | Compile Kotlin Framework**, replace the `./gradlew` line with:

    ```bash
    ./gradlew :shared:embedAndSignAppleFrameworkForXcode
    ```

3. In **Build Settings | Framework Search Paths**, keep `$(inherited)` and set the Kotlin framework path
   for both Debug and Release to `$(SRCROOT)/../shared/build/xcode-frameworks/$(CONFIGURATION)/$(SDK_NAME)`.
   Remove the old `composeApp` path.
4. Leave `import ComposeApp` in `ContentView.swift` unchanged. It matches `baseName = "ComposeApp"`
   in `shared/build.gradle.kts`, not the module directory name.
5. Select an iPhone simulator and run the `iosApp` scheme. Check that the picker appears.

If all your apps share the same UI, you can stop here. Compare the module layout with the
[new-project-structure branch](https://github.com/kotlin-hands-on/get-started-with-cm/tree/new-project-structure).

### (Optional) Separate shared logic and shared UI {collapsible="true"}

If a platform uses a native UI, it can depend on the business logic without pulling in Compose.
In this sample, you'll move the time calculation into `sharedLogic` and keep all four apps using the same Compose UI.

#### Create a shared logic module

1. Add `include(":sharedLogic")` to `settings.gradle.kts` and create `sharedLogic/build.gradle.kts`:

    ```kotlin
    import org.jetbrains.kotlin.gradle.ExperimentalWasmDsl
    import org.jetbrains.kotlin.gradle.dsl.JvmTarget

    plugins {
        alias(libs.plugins.kotlinMultiplatform)
        alias(libs.plugins.androidMultiplatformLibrary)
    }

    kotlin {
        android {
            namespace = "compose.project.demo.composedemo.logic"
            compileSdk = libs.versions.android.compileSdk.get().toInt()
            minSdk = libs.versions.android.minSdk.get().toInt()
            compilerOptions {
                jvmTarget.set(JvmTarget.JVM_11)
            }
        }
        iosArm64()
        iosSimulatorArm64()
        jvm()
        js { browser() }
        @OptIn(ExperimentalWasmDsl::class)
        wasmJs { browser() }

        sourceSets {
            commonMain.dependencies {
                api(libs.kotlinx.datetime)
            }
        }
    }
    ```

   The public `currentTimeAt()` function takes a `TimeZone`, so `api` exposes the date and time library to callers.

2. Create `sharedLogic/src/commonMain/kotlin/Time.kt` with these declarations:

    ```kotlin
    package compose.project.demo.composedemo

    import kotlin.time.Clock
    import kotlinx.datetime.LocalTime
    import kotlinx.datetime.TimeZone
    import kotlinx.datetime.toLocalDateTime
    ```

3. Move the entire `currentTimeAt()` function, including the nested `formatted()` function, from `App.kt`
   to the end of `Time.kt`. Remove the `Clock`, `LocalTime`, and `toLocalDateTime` imports from `App.kt`.
   Keep `TimeZone`. Both files use the same package, so you don't need to import `currentTimeAt()`.
4. In `shared/build.gradle.kts`, replace `implementation(libs.kotlinx.datetime)` in `commonMain.dependencies {}`
   with `implementation(projects.sharedLogic)`.

#### Create a shared UI module

<!-- Rename rather than duplicate the library to preserve its resources, preview tooling, and iOS framework. -->
1. Rename the `shared` directory to `sharedUI`. In `settings.gradle.kts`, replace `include(":shared")`
   with `include(":sharedUI")`. Keep `include(":sharedLogic")`.
2. Change `projects.shared` to `projects.sharedUI` in the three app build scripts.
3. In `sharedUI/src/commonMain/kotlin/compose/project/demo/composedemo/App.kt`, replace
   `composedemo.shared.generated.resources` with `composedemo.sharedui.generated.resources` in all six imports.
4. Repeat the [iOS integration steps](#update-the-ios-integration) with `sharedUI` instead of `shared`
   in the Gradle task and framework search paths. Keep `import ComposeApp`.
5. Run the Android, desktop, and web apps again using the commands above. Select **Japan** and check
   the displayed time. The UI now calls `currentTimeAt()` in `sharedLogic`.
