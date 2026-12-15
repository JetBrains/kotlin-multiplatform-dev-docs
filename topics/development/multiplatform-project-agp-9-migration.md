[//]: # (title: Updating multiplatform projects with Android apps to use AGP 9)
<show-structure for="chapter,procedure" depth="3"/>

With the default settings in Android Gradle plugin (AGP) 9.0, you can't apply the Kotlin Multiplatform (KMP)
plugin in the same module as `com.android.application` or `com.android.library`.

If your Android app and shared code are in the same module, move the Android entry point into a separate
application module. In the shared module, use the [Android-KMP library plugin](https://developer.android.com/kotlin/multiplatform/plugin)
to keep Android as a target.

<video src="https://www.youtube.com/v/m0Cq6J-V_RY" title="Migrating Kotlin projects to Android Gradle plugin 9.0"/>

If you're migrating a library, follow the [Android library migration guide](https://developer.android.com/kotlin/multiplatform/plugin#migrate).
The same guide applies to your app's shared module if it contains Android tests, Java sources, consumer
ProGuard rules, or dependencies on Android libraries with product flavors.

> You can hand over the migration to your AI agent of choice using our [prepared skill](https://github.com/Kotlin/kotlin-agent-skills/blob/main/skills/kotlin-tooling-agp9-migration/SKILL.md).
> Keep in mind that AI processing results are not entirely predictable.
>
{style="note"}

<!-- Link to the AGP compatibility requirements instead of predicting an AGP 10 release date or suggesting a single legacy flag. -->
## Before you start

* For [AGP 9.0](https://developer.android.com/build/releases/agp-9-0-0-release-notes), use Gradle 9.1.0 or later
  and JDK 17 or later. Built-in Kotlin requires Kotlin Gradle plugin 2.2.10 or later.
* If you're using an IDE, use Android Studio Otter 3 Feature Drop (2025.2.3) or later,
  or IntelliJ IDEA 2026.1 or later with the Android plugin updated.

> If you need to postpone the migration, you can temporarily [opt out of built-in Kotlin](https://developer.android.com/build/migrate-to-built-in-kotlin#opt-out-of-built-in-kotlin)
> by setting both `android.builtInKotlin=false` and `android.newDsl=false` in `gradle.properties`.
> This tutorial assumes that the properties are **not** set.
> 
{style="note"}

## Migration of a sample app

Start with the [old-project-structure](https://github.com/kotlin-hands-on/get-started-with-cm/tree/old-project-structure)
branch of the Compose Multiplatform sample.
It uses AGP 8 and Gradle 8.14, and contains both the
Android activity and the shared time zone picker in a single Gradle module, `composeApp`.
To get a fresh copy, run:

```bash
git clone --branch old-project-structure --single-branch https://github.com/kotlin-hands-on/get-started-with-cm.git
cd get-started-with-cm
```

Use JDK 21 and install Android SDK Platform 36. Before you make any changes,
build the original Android app from the project root:

```bash
./gradlew :composeApp:assembleDebug
```

On Windows, use `gradlew.bat` instead of `./gradlew`.

You'll [update the build tools](#update-the-android-gradle-plugin-version),
[move the Android app into `androidApp`](#android-app), and
[configure `composeApp` as a multiplatform library](#configure-the-shared-module-to-use-the-android-kmp-library-plugin).
Make all three changes before syncing or building again: The old module configuration doesn't work with AGP 9.0 defaults.

### Update the Android Gradle plugin version

1. In `gradle/wrapper/gradle-wrapper.properties`, replace the `distributionUrl` line with:

    ```text
    distributionUrl=https\://services.gradle.org/distributions/gradle-9.1.0-bin.zip
    ```

2. In `gradle/libs.versions.toml`, update `agp` in the `[versions]` section:

    ```toml
    agp = "9.0.1"
    ```

### Extract the Android app entry point {id="android-app"}

<!-- The multiplatform-project-recommended-structure.md tutorial includes this section after removing the legacy flags.
     Keep version changes outside it. -->
Move the Android activity into a new `androidApp` module and keep the shared UI in `composeApp`.
Complete both module configurations before syncing with Gradle.

#### Register the Android-KMP library plugin

1. In the `[plugins]` section of `gradle/libs.versions.toml`, keep `androidApplication` and replace the `androidLibrary` entry with:

    ```toml
    androidMultiplatformLibrary = { id = "com.android.kotlin.multiplatform.library", version.ref = "agp" }
    ```

2. In the root `build.gradle.kts` file, replace `alias(libs.plugins.androidLibrary) apply false` with:

    ```kotlin
    alias(libs.plugins.androidMultiplatformLibrary) apply false
    ```

#### Create the Android app module

1. Create an `androidApp` directory at the project root and add this line to `settings.gradle.kts`:

    ```kotlin
    include(":androidApp")
    ```

2. Create the `androidApp/src/main` directory and move the contents of `composeApp/src/androidMain` there.
   The `main` directory should now contain `AndroidManifest.xml`, `kotlin/` with `MainActivity.kt`, and the `res` directory.
   Leave the package declaration in `MainActivity.kt` unchanged.

   > In your own project, keep Android [actual declarations](multiplatform-expect-actual.md) for shared code
   > in `composeApp/src/androidMain`. Move only the files that belong to the Android app.
   >
   {style="note"}

3. Create `androidApp/build.gradle.kts` and in it, add the following plugins:

    ```kotlin
    plugins {
        alias(libs.plugins.androidApplication)
        alias(libs.plugins.composeCompiler)
    }
    ```

   AGP 9.0 [includes Kotlin support](https://developer.android.com/build/migrate-to-built-in-kotlin),
   so you don't need to apply `org.jetbrains.kotlin.android`.
   
   > In your own app, also check the linked migration guide if you use `kotlin-kapt`,
   > `android.kotlinOptions {}`, or `kotlin.sourceSets {}` in the Android application module.
   > 
   {style="note"}

4. Move the entire top-level `android {}` block from `composeApp/build.gradle.kts` into
   `androidApp/build.gradle.kts`, below `plugins {}`. Keep the namespace and application ID
   `compose.project.demo.composedemo`, as well as the Java 11 compile options.

5. In `androidApp/build.gradle.kts`, add a dependency on `composeApp` so that `MainActivity` can call `App()`.
   Include the activity and preview dependencies, and keep UI tooling in debug builds only:

    ```kotlin
    dependencies {
        implementation(projects.composeApp)
        implementation(libs.androidx.activity.compose)
        implementation(libs.compose.uiToolingPreview)
        debugImplementation(libs.compose.uiTooling)
    }
    ```

#### Configure the shared module to use the Android-KMP library plugin

Make the following changes in `composeApp/build.gradle.kts`:

1. In `plugins {}`, replace `alias(libs.plugins.androidApplication)` with:

    ```kotlin
    alias(libs.plugins.androidMultiplatformLibrary)
    ```

2. Inside `kotlin {}`, replace the entire `androidTarget {}` block with the following `android {}` block.
   Give the library its own namespace and keep the sample's SDK settings and JVM target.
   Enable Android resources so the app can load the flag images from `commonMain/composeResources`:

    ```kotlin
    android {
        namespace = "compose.project.demo.composedemo.shared"
        compileSdk = libs.versions.android.compileSdk.get().toInt()
        minSdk = libs.versions.android.minSdk.get().toInt()
        androidResources.enable = true

        compilerOptions {
            jvmTarget.set(JvmTarget.JVM_11)
        }
    }
    ```

3. In `kotlin.sourceSets {}`, remove `androidMain.dependencies {}`. Keep `commonMain.dependencies {}`
   unchanged, including its `libs.compose.uiToolingPreview` dependency.
4. In the top-level `dependencies {}` block, replace `debugImplementation` with `androidRuntimeClasspath`:

    ```kotlin
    dependencies {
        androidRuntimeClasspath(libs.compose.uiTooling)
    }
    ```

   The Android-KMP library plugin doesn't create a `debug` build type.
   This dependency supplies [preview tooling](compose-previews.md) for `App()` in `commonMain`.
   Keep `debugImplementation` in `androidApp` for the preview in `MainActivity.kt`.

The Android app now runs from `androidApp`. The time zone picker and its flag images still come from `composeApp`.

#### Build and run the Android app

Verify that the new entry point works: in the IDE, sync the project with Gradle,
select the **androidApp** run configuration and a target device, and click **Run**.

### Check out the sample after the migration

The final state of the project following the steps above is available in the
[android-app-extracted](https://github.com/kotlin-hands-on/get-started-with-cm/tree/android-app-extracted) branch.

## What's next

To continue with the [recommended project structure](multiplatform-project-recommended-structure.md),
keep your migrated project and skip to the [desktop app step](multiplatform-project-recommended-structure.md#desktop-jvm-app).
The [new-project-structure](https://github.com/kotlin-hands-on/get-started-with-cm/tree/new-project-structure)
branch shows this broader refactoring with `androidApp`, `desktopApp`, `webApp`, and `shared` modules.
