[//]: # (title: Compose UI previews)

You can annotate composables with `@Preview` to see your UI rendered in the IDE (IntelliJ IDEA and Android Studio) without running an emulator:

![Preview composables in IDE](compose-preview-split.png){width=700 style="block"}

The [core Jetpack Compose `@Preview` annotation](https://developer.android.com/develop/ui/compose/tooling/previews) allows 
you to visualize individual components with test data in various configurations.
Additionally, you can use [Compose Hot Reload](compose-hot-reload.md) to instantly see code changes reflected in a live 
application running on the desktop JVM target.

> To enable Compose previews in common code of your Kotlin Multiplatform project,
> you need an Android target, since previews rely on Android libraries.
> 
{style="note"}

Starting with Compose Multiplatform 1.10.0, the original AndroidX `@Preview` annotation is multiplatform.
It replaces the [limited implementation](#deprecated-annotation) from earlier versions.

On this page, you can find:

* [how to enable previews](#preview-setup) in common code for different project configurations,
* [how to use and customize previews](#use-previews) with additional parameters,
* [overview of supported combinations](#alternative-configurations) of Compose Multiplatform, AGP, and annotations.

## Preview setup

### New project

If you're starting from scratch, create a new project using the IDE wizard, which comes pre-configured
with preview support:

1. Install the [Kotlin Multiplatform IDE plugin](https://plugins.jetbrains.com/plugin/14936-kotlin-multiplatform),
available for both IntelliJ IDEA and Android Studio.
2. Follow the [Create a project section](quickstart.md#create-a-project) in the Kotlin Multiplatform quickstart guide.

The new project created with a wizard includes an `App()` function annotated with `@Preview`:

![Preview composables in IDE](compose-preview-split-wizard.png){width=700 style="block"}

### Existing project

To enable preview support in an existing project:

> This setup assumes your project is configured with:
> * Compose Multiplatform 1.10 or later.
> * Android configured with AGP 9.0 or later.
> 
> Alternative configurations are described in a [dedicated section](#alternative-configurations).
>
{style="quote"}

1. Add the necessary dependencies to the `build.gradle.kts` file of the KMP module that contains your shared UI:
   * The annotation dependency for the `commonMain` source set:

     ```kotlin
     kotlin {
         sourceSets {
             commonMain.dependencies {
                 implementation("org.jetbrains.compose.ui:ui-tooling-preview:%org.jetbrains.compose%")
             }
         }
     }
     ```

   * The tooling dependency on the Android runtime classpath. Declare the dependency in the
     top-level `dependencies {}` block:

     ```kotlin
     dependencies {
         androidRuntimeClasspath("org.jetbrains.compose.ui:ui-tooling:%org.jetbrains.compose%")
     }
     ```

2. Add the `@Preview` annotation to a composable:

   ```kotlin
   import androidx.compose.foundation.layout.Box
   import androidx.compose.material3.Text
   import androidx.compose.runtime.Composable
   import androidx.compose.ui.tooling.preview.Preview
   
   @Preview(widthDp = 50, heightDp = 50)
   @Composable
   fun SquareComposablePreview() {
       Box {
           Text("Hello World")
       }
   }
   ```

To see the preview, switch the editor to the **Split** or **Design** mode:

![Preview composables in IDE](compose-preview-split-existing-project.png){width=700 style="block"}

If the preview is empty, build the project or sync it with Gradle files.

## Use previews

Compose Multiplatform supports the full preview functionality provided by Android tooling.
You can make previews interactive, 
copy a preview as an image, or display multiple versions of the same `@Preview` composable with different parameters.

For more details on available features, 
check out the [Android guide on previews](https://developer.android.com/develop/ui/compose/tooling/previews).

<video src="compose_preview_interactive_mode.mp4" alt="Interactive mode" width="350" preview-src="compose_preview_interactive_mode.png"/>

By configuring additional parameters, you can control how a `@Composable` function is rendered in design-time previews.
The `androidx.compose.ui.tooling.preview.Preview` annotation supports the same parameters in common code as on Android,
for example:

* `name`: The display name of the preview.
* `group`: The group name for the preview, enabling the logical organization and selective display of related previews.
* `widthDp`: The maximum width, in [dp](https://developer.android.com/reference/kotlin/androidx/compose/ui/unit/Dp).
* `heightDp`: The maximum height, in dp.
* `locale`: The current locale of the application.
* `fontScale`: The scaling factor for fonts, relative to the base density scaling.
* `showBackground`: A flag that determines whether to apply the default background color to the preview.

> The full list of available parameters is described in 
> the [Android documentation](https://developer.android.com/develop/ui/compose/tooling/previews#preview-parameters).
> 
{style="tip"}

The `androidx.compose.ui.tooling.preview` package also provides other preview tools in common code:
* Multipreview annotations: `@PreviewLightDark`, `@PreviewScreenSizes`, `@PreviewFontScale`.
* The `@PreviewParameter` annotation with `PreviewParameterProvider` for passing sample data to a preview.

## Alternative configurations

Previews can also be enabled in older versions of Compose Multiplatform and Android Gradle Plugin:

* Compose Multiplatform 1.10 or later, with the [deprecated `@Preview` annotation](#deprecated-annotation)
  and Android configured with AGP 9.0 or later.
* Compose Multiplatform 1.10 or later, with the new or the [deprecated `@Preview` annotation](#deprecated-annotation)
  and Android configured with AGP 8.x.
* Compose Multiplatform 1.9, with the [deprecated `@Preview` annotation](#deprecated-annotation)
  and Android configured with AGP 8.x.

If you're using AGP 8.x, [declare the tooling dependency](#existing-project) using `debugImplementation` instead of
`androidRuntimeClasspath`.

### Deprecated annotation (for Compose Multiplatform older than 1.10.0) {id="deprecated-annotation"}

`org.jetbrains.compose.ui.tooling.preview.Preview` is the first multiplatform implementation of the `@Preview`
annotation, emulating the Android-only experience. 
It supports a limited number of parameters, but provides basic preview functionality. 
To use it in your shared code, [add the runtime dependency to your `commonMain` source set](#existing-project):

```kotlin
kotlin {
    sourceSets {
        commonMain.dependencies {
            implementation("org.jetbrains.compose.components:components-ui-tooling-preview:<your-CMP-version>")
        }
    }
}
```

This annotation is deprecated since Compose Multiplatform 1.10. The compiler reports a warning for each usage.

## What's next

* See code changes in a running desktop app with [Compose Hot Reload](compose-hot-reload.md).
* Learn how to [test Compose Multiplatform UI](compose-test.md).
* Learn about the [relationship between Compose Multiplatform and Jetpack Compose](compose-multiplatform-and-jetpack-compose.md).
* Learn how to [migrate your project to AGP 9.0](multiplatform-project-agp-9-migration.md).
* Explore the [Android guide on previews](https://developer.android.com/develop/ui/compose/tooling/previews).
