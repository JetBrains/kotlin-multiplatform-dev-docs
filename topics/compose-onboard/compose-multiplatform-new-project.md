[//]: # (title: Fully shared code: Time zone picker app)

<secondary-label ref="IntelliJ IDEA"/>
<secondary-label ref="Android Studio"/>

This tutorial focuses on sharing as much code between platforms as possible:
the UI is implemented in common code using Compose Multiplatform,
and the functionality is based on multiplatform libraries.
For an example of sharing only the logic and keeping the UI native, see [](multiplatform-upgrade-app.md).

You'll create an application where users can select a country to see the time in the capital city of that country.
The app will load and display images in a dropdown menu and use a typical Compose layout with events, styles, themes, and modifiers.

To get from a wizard-generated project to the final result, you will:

1. [Implement the basic Compose UI layout](#implement-the-basic-layout)
2. [Try out Compose Hot Reload](#use-compose-hot-reload-to-quickly-iterate-on-the-ui)
3. [Add the multiplatform library dependency for time calculation](#add-the-kotlinx-datetime-dependency)
4. Put the app together:
   * [Support user input](#support-user-input)
   * [Add and import image resources](#introduce-images)

The tutorial helps create a demo application for all supported platforms simultaneously, since code is shared almost entirely.
But for the same reason you can freely pick and choose only platforms you are interested in.

> The final state of the project is available in our [GitHub repository](https://github.com/kotlin-hands-on/get-started-with-cm/).
>
{style="tip"}
<!-- TODO the project will be a bit different, but can be synced later -->

## Create a project

With the IDE and the Kotlin Multiplatform IDE plugin installed,
create a new Compose Multiplatform project:

1. In IntelliJ IDEA, select **File | New | Project**.
2. In the panel on the left, select **Kotlin Multiplatform**.
3. Specify the following fields in the **New Project** window:

    * **Name**: ComposeDemo
    * **Project ID** (used as the package name): compose.project.demo

4. Select the **Android**, **iOS**, **Desktop**, and **Web** targets.
   Make sure that the **Share UI** option is selected for iOS and web.
5. Once you've specified all the fields and targets, click **Create**.

   ![Create a Compose Multiplatform project](create-compose-multiplatform-project.png){width=800}

The first import takes a couple of minutes.
After it's done, make sure that all preflight checks have completed successfully (**View | Tool Windows | Project Environment Preflight Checks**).

## Implement the basic layout

The generated Compose Multiplatform project is organized in platform-specific app modules
and a shared UI module.
Each application module defines an entry point that calls the shared `App()` composable.

> To learn how shared UI code is attached to system entry points on different platforms,
> see [](compose-multiplatform-entry-points.md).
>
{style="tip"}

In this tutorial, all functional changes in the common UI code are seamlessly propagated across the apps,
but you will see a couple of changes required to make the platform setup work.

To get started, implement the basic layout in the common `App()` composable:

1. In `shared/src/commonMain/kotlin`, open the `compose.project.demo/App.kt` file and replace the `App()` composable
   with the new implementation:

    ```kotlin
    // @Composable marks a composable function:
    // a function that emits UI elements in Compose
    @Composable
    @Preview
    fun App() {
        MaterialTheme {
            var timeAtLocation by remember { mutableStateOf("No location selected") }
   
            // Declares the UI as a column that holds
            // a text label above a button
            Column(
                // Basic layout improvements that make sure that the Column()
                // fills all available space without overlapping the system bars
                modifier = Modifier
                    .safeContentPadding()
                    .fillMaxSize(),
            ) {
                // Declares a Text() that observes the timeAtLocation state
                Text(timeAtLocation)
                // Declares a Button() that also observes the timeAtLocation state
                // but shows a hardcoded time for now
                Button(onClick = { timeAtLocation = "13:30" }) {
                    Text("Show Time At Location")
                }
            }
        }
    }
    ```
   
    > The `remember` API implements Compose-specific state management.
    > The state object is wrapped in a `remember()` call to build the state once and then
    > retain it across compositions.
    > When the value of the state changes, any composables that observe it are re-invoked and redrawn.
    > This is called a _recomposition_. 
    >
    > For an in-depth introduction, see [Managing state](https://developer.android.com/develop/ui/compose/state)
    > in the Jetpack Compose documentation.  

   <inline-frame src="/docs/multiplatform/assets/compose-embeds/index.html?demo=time-state" width="100%" height="176px"/>
   
2. Run the application on Android and iOS:

   ![New Compose Multiplatform app on Android and iOS](first-compose-project-on-android-ios-3.png){width=500}

   When you run your application and click the button, the app displays the hardcoded time — 13:30.

3. Run the application on the desktop using [Compose Hot Reload](compose-hot-reload.md) by starting the **desktopApp [hot] 🔥**
   run configuration.
   The app works, but the window looks mismatched with the UI:

   ![New Compose Multiplatform app on desktop](first-compose-project-on-desktop-3.png){width=400}

   Thanks to Compose Hot Reload, you can fix this without a full restart. 

### Use Compose Hot Reload to quickly iterate on the UI

You can fix the desktop UI and verify the fix without restarting the app:

1. Update the `main.kt` file under the `desktopApp/src/` directory as follows:

    ```kotlin
    fun main() = application {
        // Sets the initial size and position
        // of the window on screen
        val state = rememberWindowState(
            size = DpSize(400.dp, 350.dp),
            position = WindowPosition(300.dp, 300.dp)
        )
        // Sets the title of the application window
        // and uses the window state initialized above
        Window(
            title = "Local Time App", 
            onCloseRequest = ::exitApplication, 
            state = state,
            // Makes sure that the window is always on top
            // to make debugging and UI iteration easier
            alwaysOnTop = true
        ) {
            App()
        }
    }
    ```

2. Follow the IDE's suggestions to import the missing symbols.
   Pick the `androidx.compose.ui.window` version for the `rememberWindowState()` function.

3. To see the app automatically update, save the modified files (<shortcut>⌘ S</shortcut> / <shortcut>Ctrl+S</shortcut>).
   The window should adjust:

   ![Compose Hot Reload](compose-hot-reload-resize.gif)

## Add the `kotlinx-datetime` dependency

To work with time zones and time calculation, you'll use the [`kotlin.time`](https://kotlinlang.org/docs/time-measurement.html)
classes together with the multiplatform [`kotlinx-datetime`](https://github.com/Kotlin/kotlinx-datetime)
library.

While `kotlin.time` is always available as part of the standard library,
`kotlinx-datetime` needs to be configured as an explicit dependency.
It is a multiplatform library, and you'll use it only in common code.
Therefore, you have to specify the dependency only once, with [additional configuration needed only for web](#add-the-kotlinx-datetime-dependency-for-the-web-app).

Follow the instructions from the [library's repository](https://github.com/Kotlin/kotlinx-datetime#gradle):

1. Open the `gradle/libs.versions.toml` file and add the `kotlinx-datetime` dependency to the [version catalog](https://docs.gradle.org/current/userguide/version_catalogs.html):

    ```toml
    [versions]
    kotlinx-datetime = "%dateTimeVersion%"

    [libraries]
    kotlinx-datetime = { module = "org.jetbrains.kotlinx:kotlinx-datetime", version.ref = "kotlinx-datetime" }
    ```

2. Open the `shared/build.gradle.kts` file and add a reference to the version catalog entry
   in the `commonMain` source set configuration:

    ```kotlin
    kotlin {
        // ... 
        sourceSets {
            commonMain.dependencies {
                // ...
                implementation(libs.kotlinx.datetime)
            } 
        }
    }
    ```

3. Press double **Shift**, then find and execute the **Sync Project with Gradle Files** command.

Now you can use `kotlinx-datetime` APIs in your common code.
For the web target, you need to work around the limitations of time zone support in JavaScript and Wasm/JS
as described in the [section below](#add-the-kotlinx-datetime-dependency-for-the-web-app).

> For more general information on how to manage multiplatform dependencies,
> see [](multiplatform-add-dependencies.md).
>
{style="tip"}

### Add the `kotlinx-datetime` dependency for the web app

For the web target, time zone support also requires the [`js-joda`](https://js-joda.github.io/js-joda/) npm package:

1. Add a reference to the package in the `webApp/build.gradle.kts` file:

    ```kotlin
    kotlin {
        // ...
        sourceSets {
            // ...
            webMain.dependencies {
                implementation(npm("@js-joda/timezone", "%js-joda-timezone%"))
            }
        }
    }
    
    ```

   Adding the dependency to the `webMain` source set makes the library available to both the `wasmJs` and `js` targets.

2. Press double **Shift**, then find and execute the **Sync Project with Gradle Files** command.

3. In the **Terminal** tool window, run the following command to update the `yarn.lock` file with the latest dependency versions:

    ```shell
    ./gradlew kotlinUpgradeYarnLock kotlinWasmUpgradeYarnLock
    ```

4. In the `webApp/src/webMain/kotlin/.../main.kt` file, use the `@JsModule` annotation to import the `js-joda` npm package.
   Replace the `main()` function with the following code:

    ```kotlin
    import kotlin.js.ExperimentalWasmJsInterop
    import kotlin.js.JsModule

    @OptIn(ExperimentalWasmJsInterop::class)
    @JsModule("@js-joda/timezone")
    external object JsJodaTimeZoneModule
    
    private val jsJodaTz = JsJodaTimeZoneModule
    
    @OptIn(ExperimentalComposeUiApi::class)
    fun main() {
        ComposeViewport {
            App()
        }
    }
    ```
   {initial-collapse-state="collapsed" collapsible="true" collapsed-title='@JsModule("@js-joda/timezone")'}

> When committing your project to version control, include the `yarn.lock` file generated in the `kotlin-js-store` directory.
> A synchronized `yarn.lock` ensures that anyone who builds the project uses the same versions of JavaScript dependencies.
>
{style="note"}

## Support user input

For simplicity, you won't implement complex logic for specifying and validating time zones.
The app will offer several countries to choose from and display the time in the selected country's capital:

1. In `shared/src/commonMain/kotlin`, open the `compose.project.demo/App.kt` file
   and add a data class to hold country information above the `App()` composable:

    ```kotlin
    // Simplified representation of time zones for this example 
    data class Country(val name: String, val zone: TimeZone)
    
    // Hard-codes the list of supported countries
    // with specific associated time zones
    fun defaultCountries() = listOf(
        Country("Japan", TimeZone.of("Asia/Tokyo")),
        Country("France", TimeZone.of("Europe/Paris")),
        Country("Mexico", TimeZone.of("America/Mexico_City")),
        Country("Indonesia", TimeZone.of("Asia/Jakarta")),
        Country("Egypt", TimeZone.of("Africa/Cairo")),
    )
    ```

2. In the same `App.kt` file, add a `currentTimeAt()` function that calculates local time for a given time zone.
   To display the time as `HH:MM:SS`, the function describes the format with the `kotlinx-datetime`
   [format builder](https://github.com/Kotlin/kotlinx-datetime#working-with-other-string-formats),
   which pads each component with zeros to two digits:

    ```kotlin
    // Takes a TimeZone parameter to calculate time
    fun currentTimeAt(location: String, zone: TimeZone): String {
        // Describes the time format: hours, minutes, and seconds,
        // each zero-padded to two digits and separated by colons
        val timeFormat = LocalTime.Format {
            hour()
            char(':')
            minute()
            char(':')
            second()
        }

        val time = Clock.System.now()
        val localTime = time.toLocalDateTime(zone).time

        return "The time in $location is ${localTime.format(timeFormat)}"
    }
    ```

3. Update the `App()` composable to use the added functionality:
   Present the list of countries as a dropdown and calculate time instead of hardcoding it.
   Replace the entire `App()` function with the following:

    ```kotlin
    // Now requires a list of countries to display in the dropdown menu
    @Composable
    @Preview
    fun App(countries: List<Country> = defaultCountries()) {
      MaterialTheme {
          var showCountries by remember { mutableStateOf(false) }
          var timeAtLocation by remember { mutableStateOf("No location selected") }
    
    
          // Composables receive .padding() modifiers to add some space
          // between controls and around them
          Column(
              modifier = Modifier
                  .padding(20.dp)
                  .safeContentPadding()
                  .fillMaxSize(),
          ) {
              Text(
                  timeAtLocation,
                  style = TextStyle(fontSize = 20.sp),
                  textAlign = TextAlign.Center,
                  modifier = Modifier.fillMaxWidth().align(Alignment.CenterHorizontally),
              )
              Row(modifier = Modifier.padding(start = 20.dp, top = 10.dp)) {
                  DropdownMenu(
                      // Uses a remembered value to control
                      // the visibility of the dropdown menu
                      expanded = showCountries,
                      onDismissRequest = { showCountries = false }
                  ) {
                      // Creates a dropdown menu item for each country
                      countries.forEach { (name, zone) ->
                          DropdownMenuItem(
                              text = { Text(name) },
                              onClick = {
                                  timeAtLocation = currentTimeAt(name, zone)
                                  showCountries = false
                              }
                          )
                      }
                  }
              }
    
              Button(modifier = Modifier.padding(start = 20.dp, top = 10.dp),
                  onClick = { showCountries = !showCountries }) {
                  Text("Select Location")
              }
          }
      }
    }
    ```
    {initial-collapse-state="collapsed" collapsible="true" collapsed-title="countries.forEach { (name, zone) ->"}
   
4. Follow the IDE's suggestions to import the missing symbols:
   * When importing `Row()`, pick the `@Composable` version.
   * When importing `Clock`, pick the version from the `kotlin.time` package.

Run the application to see the redesigned version:

<tabs>
    <tab id="mobile-country-list" title="Android and iOS">
        <img src="first-compose-project-on-android-ios-7.png" alt="The country list in the Compose Multiplatform app on Android and iOS" width="500"/>
    </tab>
    <tab id="desktop-country-list" title="Desktop">
        <img src="first-compose-project-on-desktop-8.png" alt="The country list in the Compose Multiplatform app on desktop" width="350"/>
    </tab>
   <tab id="web-country-list" title="Web">
        <img src="first-compose-project-on-web-6.png" alt="The country list in the Compose Multiplatform app on the web" width="500"/>
    </tab>
</tabs>

> For details on creating new emulators or running apps on physical devices, see [](build-and-run-kmp.md).
>
{style="note"}

## Introduce images

To better present different countries, add flag images next to country names in the dropdown.

To do that, place images in the correct directory,
then add code to load and display them:

1. Download flag images from [Flag CDN](https://flagcdn.com/) to match the list of countries
   you have already created. In this case, these
   are [Japan](https://flagcdn.com/w320/jp.png), [France](https://flagcdn.com/w320/fr.png), [Mexico](https://flagcdn.com/w320/mx.png), [Indonesia](https://flagcdn.com/w320/id.png),
   and [Egypt](https://flagcdn.com/w320/eg.png).

2. Move the images to the `shared/src/commonMain/composeResources/drawable` directory so that the same flags are available on all platforms:

   ![Compose Multiplatform resources project structure](compose-resources-project-structure.png){width=300}

3. Make sure the image names are exactly as shown above: Compose Multiplatform generates accessors based on file names.

4. Update the UI code to use the images.
   Replace the entire code in the `commonMain/kotlin/.../App.kt` file with the following:

    ```kotlin
    package compose.project.demo

    import androidx.compose.foundation.Image
    import androidx.compose.foundation.layout.Column
    import androidx.compose.foundation.layout.Row
    import androidx.compose.foundation.layout.fillMaxSize
    import androidx.compose.foundation.layout.fillMaxWidth
    import androidx.compose.foundation.layout.padding
    import androidx.compose.foundation.layout.safeContentPadding
    import androidx.compose.foundation.layout.size
    import androidx.compose.material3.Button
    import androidx.compose.material3.DropdownMenu
    import androidx.compose.material3.DropdownMenuItem
    import androidx.compose.material3.MaterialTheme
    import androidx.compose.material3.Text
    import androidx.compose.runtime.*
    import androidx.compose.ui.Alignment
    import androidx.compose.ui.Modifier
    import androidx.compose.ui.text.TextStyle
    import androidx.compose.ui.text.style.TextAlign
    import androidx.compose.ui.tooling.preview.Preview
    import androidx.compose.ui.unit.dp
    import androidx.compose.ui.unit.sp
    import kotlinx.datetime.LocalTime
    import kotlinx.datetime.TimeZone
    import kotlinx.datetime.format
    import kotlinx.datetime.format.char
    import kotlinx.datetime.toLocalDateTime
    import kotlin.time.Clock
    import composedemo.shared.generated.resources.Res
    import composedemo.shared.generated.resources.eg
    import composedemo.shared.generated.resources.fr
    import composedemo.shared.generated.resources.id
    import composedemo.shared.generated.resources.jp
    import composedemo.shared.generated.resources.mx
    import org.jetbrains.compose.resources.DrawableResource
    import org.jetbrains.compose.resources.painterResource
    
    // The type now also holds a reference to the flag image
    data class Country(val name: String, val zone: TimeZone, val image: DrawableResource)

    fun currentTimeAt(location: String, zone: TimeZone): String {
        val timeFormat = LocalTime.Format {
            hour()
            char(':')
            minute()
            char(':')
            second()
        }

        val time = Clock.System.now()
        val localTime = time.toLocalDateTime(zone).time

        return "The time in $location is ${localTime.format(timeFormat)}"
    }

    // Initializes the list with imported Compose Multiplatform resources
    // and returns it
    fun defaultCountries() = listOf(
        Country("Japan", TimeZone.of("Asia/Tokyo"), Res.drawable.jp),
        Country("France", TimeZone.of("Europe/Paris"), Res.drawable.fr),
        Country("Mexico", TimeZone.of("America/Mexico_City"), Res.drawable.mx),
        Country("Indonesia", TimeZone.of("Asia/Jakarta"), Res.drawable.id),
        Country("Egypt", TimeZone.of("Africa/Cairo"), Res.drawable.eg)
    )

    @Composable
    @Preview
    fun App(countries: List<Country> = defaultCountries()) {
        MaterialTheme {
            var showCountries by remember { mutableStateOf(false) }
            var timeAtLocation by remember { mutableStateOf("No location selected") }

            Column(
                modifier = Modifier
                    .padding(20.dp)
                    .safeContentPadding()
                    .fillMaxSize(),
            ) {
                Text(
                    timeAtLocation,
                    style = TextStyle(fontSize = 20.sp),
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().align(Alignment.CenterHorizontally),
                )
                Row(modifier = Modifier.padding(start = 20.dp, top = 10.dp)) {
                    DropdownMenu(
                        expanded = showCountries,
                        onDismissRequest = { showCountries = false }
                    ) {
                        countries.forEach { (name, zone, image) ->
                            // Each country is displayed in a 'DropdownMenuItem'
                            // as a flag ('Image()') and a name ('Text()')
                            DropdownMenuItem(
                                text = { Row(verticalAlignment = Alignment.CenterVertically) {
                                    Image(
                                        // 'painterResource()' supplies the Painter object
                                        // required by 'Image()'
                                        painterResource(image),
                                        modifier = Modifier.size(50.dp).padding(end = 10.dp),
                                        contentDescription = "$name flag"
                                    )
                                    Text(name)
                                } },
                                onClick = {
                                    timeAtLocation = currentTimeAt(name, zone)
                                    showCountries = false
                                }
                            )
                        }
                    }
                }

                Button(modifier = Modifier.padding(start = 20.dp, top = 10.dp),
                    onClick = { showCountries = !showCountries }) {
                    Text("Select Location")
                }
            }
        }
    }
    ```
    {initial-collapse-state="collapsed" collapsible="true" collapsed-title="import composedemo.shared.generated.resources.Res"}

5. Run the application to see the new behavior:

<tabs>
    <tab id="mobile-flags" title="Android and iOS">
        <img src="first-compose-project-on-android-ios-8.png" alt="The country flags in the Compose Multiplatform app on Android and iOS" width="500"/>
    </tab>
    <tab id="desktop-flags" title="Desktop">
        <img src="first-compose-project-on-desktop-9.png" alt="The country flags in the Compose Multiplatform app on desktop" width="350"/>
    </tab>
   <tab id="web-flags" title="Web">
        <img src="first-compose-project-on-web-7.png" alt="The country flags in the Compose Multiplatform app on the web" width="500"/>
    </tab>
</tabs>

> You can find the final state of the project in our [GitHub repository](https://github.com/kotlin-hands-on/get-started-with-cm/).
>
{style="note"}

## What's next

This tutorial covers the basic building blocks of a multiplatform project.
To dive deeper into specifics:
* **Kotlin Multiplatform**
  * See an [alternative tutorial](multiplatform-upgrade-app.md), where the application UI is native and only business logic is shared. 
  * Read in depth about [mechanisms for sharing code available with Kotlin Multiplatform](multiplatform-share-on-platforms.md). 
  * Learn about the [principles behind the structure of a Kotlin Multiplatform project](multiplatform-discover-project.md).
  * For more information on how to manage multiplatform dependencies, see [](multiplatform-add-dependencies.md).
* **Compose Multiplatform**
  * Learn about the [fundamentals of Compose layouts](compose-layout.md) and [working with Compose modifiers](compose-layout-modifiers.md).
  * Learn about the [possibilities and challenges of multiplatform resources in Compose](compose-multiplatform-resources.md).
* **Tutorials for more advanced projects**
  * [Share data and network logic using Ktor and SQLDelight](multiplatform-ktor-sqldelight.md).
  * [Migrate an advanced Android app to KMP](migrate-from-android.md).
* Look through the [curated list of sample multiplatform projects](multiplatform-samples.md).

Join the community:

* ![Slack](slack.svg){width=25}{type="joined"} **Kotlin Slack**: Get help and participate in discussions about KMP and Compose Multiplatform.
  Request an [invitation](https://surveys.jetbrains.com/s3/kotlin-slack-sign-up) and join
  the [#multiplatform](https://kotlinlang.slack.com/archives/C3PQML5NU)
  and [#compose](https://kotlinlang.slack.com/archives/CJLTWPH7S) channels.
* ![GitHub](git-hub.svg){width=25}{type="joined"} **Compose Multiplatform GitHub**: Star [the repository](https://github.com/JetBrains/compose-multiplatform) and contribute.
* ![Stack Overflow](stackoverflow.svg){width=25}{type="joined"} **Stack Overflow**: Subscribe to
  the ["kotlin-multiplatform" tag](https://stackoverflow.com/questions/tagged/kotlin-multiplatform).
* ![YouTube](youtube.svg){width=25}{type="joined"} **Kotlin YouTube channel**: Subscribe and watch videos
  about [Kotlin Multiplatform](https://www.youtube.com/playlist?list=PLlFc5cFwUnmy_oVc9YQzjasSNoAk4hk_C).
