[//]: # (title: Test your multiplatform app – tutorial)

<secondary-label ref="IntelliJ IDEA"/>
<secondary-label ref="Android Studio"/>

<tldr>
<p>This tutorial uses IntelliJ IDEA, but you can also follow it in Android Studio – both IDEs share the same core
functionality and Kotlin Multiplatform support.</p>
</tldr>

In this tutorial, you'll learn how to create, configure, and run tests in a Kotlin Multiplatform project.

Tests for multiplatform projects fall into two categories:

* **Tests for common code.** You write them once with the [`kotlin.test`](https://kotlinlang.org/api/latest/kotlin.test/)
  library, and they run on every target with a platform-specific test runner.
* **Tests for platform-specific code.** They test platform-specific logic and can use the API of the platform's
  testing framework, such as JUnit on Android.

First, you'll set up, create, and run unit tests for common code in a simple project.
Then, you'll add platform-specific code and tests for Android and iOS.

> This tutorial assumes that you are familiar with:
>
> * The layout of a Kotlin Multiplatform project. If you are not, complete the
>   [Make your Android application work on iOS](multiplatform-upgrade-app.md) tutorial first.
> * The basics of unit testing frameworks, such as [JUnit](https://junit.org/).
>
{style="tip"}

## Test a simple multiplatform project

### Create a project

1. In the [quickstart](quickstart.md), complete the instructions to [set up your environment for Kotlin Multiplatform development](quickstart.md#set-up-the-environment).
2. In IntelliJ IDEA, select **File** | **New** | **Project**.
3. In the panel on the left, select **Kotlin Multiplatform**.
4. Fill in the following fields in the **New Project** window:

    * **Name**: KMP testing
    * **Project ID**: kmp.project.testing

5. Select the **Android** target.
   If you're developing on macOS, select **iOS** as well and select the **Share UI** option.
6. Deselect **Include tests** and click **Create**.

   ![Create simple multiplatform project](create-test-multiplatform-project.png){width=800}

The wizard puts the shared code, including the Compose Multiplatform UI, in the `shared` module.
You'll add all code and tests from this tutorial to this module.

### Write code

1. In the `shared/src/commonMain/kotlin` directory, create a new `common.example.search` package.
2. In this package, create a `Grep.kt` file with the following function:

    ```kotlin
    fun grep(lines: List<String>, pattern: String, action: (String) -> Unit) {
        val regex = pattern.toRegex()
        lines.filter(regex::containsMatchIn)
            .forEach(action)
    }
    ```

This function resembles the [UNIX `grep` command](https://en.wikipedia.org/wiki/Grep). 
It takes lines of text, a pattern that is used as a regular expression, and a function that is called for every line 
that matches the pattern.

> When you create a Kotlin file in a package, the IDE adds the `package` declaration to the file.
> Code examples in this tutorial omit `package` declarations.
>
{style="note"}

### Add tests

To test the common code, you need the `commonTest` source set with the [`kotlin.test`](https://kotlinlang.org/api/latest/kotlin.test/) 
library as a dependency.

1. In the `shared/build.gradle.kts` file, check that the `commonTest` source set has a `kotlin.test` dependency:

    ```kotlin
    kotlin {
        //...
        sourceSets {
            //...
            commonTest.dependencies {
                implementation(libs.kotlin.test)
            }
        }
    }
    ```

   The wizard adds this dependency even when you deselect the **Include tests** option.

2. Create the directory for the `commonTest` source set:

    1. Right-click the `shared/src` directory and select **New | Directory**. The IDE presents a list of options.
    2. Start typing the `commonTest/kotlin` path to narrow down the selection, then choose it from the list:

       ![Creating common test directory](create-common-test-dir.png){width=350}

3. In the `commonTest/kotlin` directory, create a new `common.example.search` package.
4. In this package, create a `GrepTest.kt` file with the following unit test:

    ```kotlin
    import kotlin.test.Test
    import kotlin.test.assertContains
    import kotlin.test.assertEquals
    
    class GrepTest {
        companion object {
            val sampleData = listOf(
                "123 abc",
                "abc 123",
                "123 ABC",
                "ABC 123"
            )
        }
    
        @Test
        fun shouldFindMatches() {
            val results = mutableListOf<String>()
            grep(sampleData, "[a-z]+") {
                results.add(it)
            }
    
            assertEquals(2, results.size)
            for (result in results) {
                assertContains(result, "abc")
            }
        }
    }
    ```

    The imported annotations and assertions are neither platform- nor framework-specific.
    When you run the test, a platform-specific framework provides a compatible test runner.

#### Explore the `kotlin.test` API {initial-collapse-state="collapsed" collapsible="true"}

The [`kotlin.test`](https://kotlinlang.org/api/latest/kotlin.test/) library provides platform-agnostic
annotations and assertions for your tests.
Annotations, such as `Test`, map to the annotations of the selected framework or their nearest equivalent.

Assertions are executed through an implementation of the [`Asserter` interface](https://kotlinlang.org/api/latest/kotlin.test/kotlin.test/-asserter/).
This interface defines the checks commonly performed in testing.
The API has a default implementation, but typically a framework-specific implementation is used.

For example, the JUnit 4, JUnit 5, and TestNG frameworks are supported on the JVM.
In Android local tests, a call to `assertEquals()` results in a call to `asserter.assertEquals()`, where the `asserter`
object is an instance of `JUnit4Asserter`.
In iOS tests, the default implementation of the `Asserter` type is used with the Kotlin/Native test runner.

### Run tests

To run the test in the IDE, use one of the following options:

* Click the **Run** icon in the gutter next to the `shouldFindMatches()` function or the `GrepTest` class.
* Right-click the `GrepTest.kt` file and select **Run**.
* Place the caret in the test and press <shortcut>⌃ ⇧ F10</shortcut>/<shortcut>Ctrl+Shift+F10</shortcut>.

The IDE asks you to select the targets to run the test on:

![Run test task](run-test-tasks.png){width=300}

* For **android (local)**, the test runs as an Android local test on the JVM of your computer with the JUnit 4 runner.
* For **iosSimulatorArm64**, the Kotlin compiler detects the test annotations and creates a _test binary_.
  The Kotlin/Native test runner executes this binary on an iOS simulator.

Here is an example of the output of a successful test run:

![Test output](run-test-results.png){width=700}

You can also run tests for a single target with Gradle:

```shell
# Android local tests
./gradlew :shared:testAndroidHostTest
# iOS simulator tests
./gradlew :shared:iosSimulatorArm64Test
```

To run only some tests, add the `--tests` option with a test class or a pattern, 
for example, `--tests "common.example.search.GrepTest"`.

## Add platform-specific code and tests

### Write tests for common code

In this section, you'll create and test a `CurrentRuntime` class that holds details of the platform
on which the code is executed.
For example, in Android local tests that run on a JVM, it holds `OpenJDK` as the name and `21.0` as the version.

1. In the `shared/src/commonMain/kotlin` directory, create a new `org.kmp.testing` package.
2. In this package, create a `CurrentRuntime.kt` file with the following implementation:

    ```kotlin
    class CurrentRuntime(val name: String, rawVersion: String?) {
        companion object {
            val versionRegex = Regex("^[0-9]+(\\.[0-9]+)?")
        }
    
        val version = parseVersion(rawVersion)
    
        override fun toString() = "$name version $version"
        
        // `CurrentRuntime` keeps only the number at the start of the version string. 
        // If there is no number, the version is `unknown`.
        private fun parseVersion(rawVersion: String?): String {
            val result = rawVersion?.let { versionRegex.find(it) }
            return result?.value ?: "unknown"
        }
    }
    ```

3. In the `shared/src/commonTest/kotlin` directory, create a new `org.kmp.testing` package.
4. In this package, create a `CurrentRuntimeTest.kt` file with the following platform- and framework-agnostic tests:

    ```kotlin
    import kotlin.test.Test
    import kotlin.test.assertEquals

    class CurrentRuntimeTest {
        @Test
        fun shouldDisplayDetails() {
            val runtime = CurrentRuntime("MyRuntime", "1.1")
            assertEquals("MyRuntime version 1.1", runtime.toString())
        }
    
        @Test
        fun shouldHandleNullVersion() {
            val runtime = CurrentRuntime("MyRuntime", null)
            assertEquals("MyRuntime version unknown", runtime.toString())
        }
    
        @Test
        fun shouldParseNumberFromVersionString() {
            val runtime = CurrentRuntime("MyRuntime", "1.2 Alpha Experimental")
            assertEquals("MyRuntime version 1.2", runtime.toString())
        }
    
        @Test
        fun shouldHandleMissingVersion() {
            val runtime = CurrentRuntime("MyRuntime", "Alpha Experimental")
            assertEquals("MyRuntime version unknown", runtime.toString())
        }
    }
    ```

To run these tests, use any of the [options described earlier](#run-tests).

### Add platform-specific tests

> This tutorial uses [expected and actual declarations](multiplatform-connect-to-apis.md) for conciseness.
> In more complex code, use interfaces and factory functions instead.
>
{style="note"}

To create an instance of `CurrentRuntime` on each platform, add the following declaration to the common `CurrentRuntime.kt` file:

```kotlin
expect fun determineCurrentRuntime(): CurrentRuntime
```

Each target needs an `actual` implementation of this function.
Otherwise, the build fails.
In the next steps, you'll add the implementations and their tests for Android and iOS.

#### For Android

1. In the `shared/build.gradle.kts` file, check that the `kotlin.android {}` block enables local tests with
   `withHostTest {}`:

   ```kotlin
   kotlin {
       android {
           //...
           withHostTest {
               isIncludeAndroidResources = true
           }
       }
   }
   ```

   The Kotlin Multiplatform wizard adds this configuration by default. 
    
2. In the `shared/src/androidMain/kotlin` directory, create a new `org.kmp.testing` package.
3. In this package, create an `AndroidRuntime.kt` file with the actual implementation of the
   `determineCurrentRuntime()` function:

    ```kotlin
    actual fun determineCurrentRuntime(): CurrentRuntime {
        val name = System.getProperty("java.vm.name") ?: "Android"
    
        val version = System.getProperty("java.version")
    
        return CurrentRuntime(name, version)
    }
    ```

4. Create the directory for the `androidHostTest` source set:
 
   1. Right-click the `shared/src` directory and select **New | Directory**. The IDE presents a list of options.
   2. Start typing the `androidHostTest/kotlin` path to narrow down the selection, then choose it from the list:

      ![Creating Android test directory](create-android-test-dir.png){width=350}

5. In the `androidHostTest/kotlin` directory, create a new `org.kmp.testing` package.
6. In this package, create an `AndroidRuntimeTest.kt` file with the following Android test:

    ```kotlin
    import kotlin.test.Test
    import kotlin.test.assertContains
    import kotlin.test.assertEquals
    
    class AndroidRuntimeTest {
        @Test
        fun shouldDetectAndroid() {
            val runtime = determineCurrentRuntime()
            assertContains(runtime.name, "OpenJDK")
            assertEquals("21.0", runtime.version)
        }
    }
    ```

   The test expects the JVM that runs Gradle. The wizard sets JDK 21 for Gradle in the `gradle/gradle-daemon-jvm.properties` file.
   If you use a different JDK, the test fails. Replace the expected values with the name and version of your JVM,
   or run the test first to see how a failed test is reported.

Android tests in the `androidHostTest` source set are _local tests_, which means they run on the JVM of your computer,
not on an Android device.
That is why the test detects OpenJDK and not Android.
Tests that run on a device or an emulator are called _instrumented tests_ and use the `androidDeviceTest` source set.
To learn how to set it up, see an example in [Testing Compose Multiplatform UI](compose-test.md#add-the-testing-library-to-dependencies)
and the [Android documentation](https://developer.android.com/studio/test/test-in-android-studio).

#### For iOS

> To run iOS tests, you need a macOS device with Xcode installed.
>
{style="note"}

1. In the `shared/src/iosMain/kotlin` directory, create a new `org.kmp.testing` package.
2. In this package, create an `IOSRuntime.kt` file with the actual implementation of the
   `determineCurrentRuntime()` function:

    ```kotlin
    import kotlin.experimental.ExperimentalNativeApi
    import kotlin.native.Platform
    
    @OptIn(ExperimentalNativeApi::class)
    actual fun determineCurrentRuntime(): CurrentRuntime {
        val name = Platform.osFamily.name.lowercase()
        return CurrentRuntime(name, null)
    }
    ```

3. Create the directory for the `iosTest` source set:
   
   1. Right-click the `shared/src` directory and select **New | Directory**. The IDE presents a list of options.
   2. Start typing the `iosTest/kotlin` path to narrow down the selection, then choose it from the list.

4. In the `iosTest/kotlin` directory, create a new `org.kmp.testing` package.
5. In this package, create an `IOSRuntimeTest.kt` file with the following iOS test:

    ```kotlin 
    import kotlin.test.Test
    import kotlin.test.assertEquals
    
    class IOSRuntimeTest {
        @Test
        fun shouldDetectOS() {
            val runtime = determineCurrentRuntime()
            assertEquals("ios", runtime.name)
            assertEquals("unknown", runtime.version)
        }
    }
    ```

### Run multiple tests and analyze reports

Your project now contains common, Android, and iOS code with tests.
The structure of the `shared` module looks like this:

![Whole project structure](code-and-test-structure.png){width=300}

To run every test in the project with the corresponding test runner, run the `allTests` Gradle task: in the IDE, 
double-click **KMPtesting | Tasks | verification | allTests** in the Gradle tool window.

![Gradle test tasks](gradle-alltests.png){width=700}

You can also run the `allTests` task in the terminal:

```shell
./gradlew allTests
```

Gradle generates HTML test reports in the `shared/build/reports/tests` directory:

![HTML reports for multiplatform tests](shared-tests-folder-reports.png){width=300}

* `allTests/index.html` combines the results of the Android local tests and the iOS simulator tests.
* `testAndroidHostTest` and `iosSimulatorArm64Test` contain the reports for each target.

Common tests run on each target, so the combined report counts them once per target:

![HTML report for multiplatform tests](multiplatform-test-report.png){width=700}

## Recommendations for testing multiplatform projects

When you work with tests in multiplatform projects, follow these recommendations:

* In common tests, use only multiplatform libraries, such as [`kotlin.test`](https://kotlinlang.org/api/latest/kotlin.test/).
  Add their dependencies to the `commonTest` source set.
* Use the `Asserter` type from the `kotlin.test` API only indirectly, through assertion functions.
  The `Asserter` instance is visible, but you don't need it in your tests.
* Stay within the testing library API.
  The compiler and the IDE prevent you from using framework-specific functionality in common tests.
* The framework that runs common tests depends on the target.
  Run your common tests on each target you support to check that your environment is set up correctly.
* In platform-specific tests, you can use the features of the platform framework, for example, annotations and extensions.
* You can run tests from the IDE and with Gradle tasks. Gradle generates HTML test reports automatically.

## What's next?

* Test your shared UI with the [Compose Multiplatform UI testing API](compose-test.md).
  UI tests in `commonTest` also run as Android local tests, which require [Robolectric](compose-test.md#run-common-ui-tests-as-android-local-tests).
  To test UI on desktop with JUnit rules, see [](compose-desktop-ui-testing.md).
* Learn how to [test localization](compose-localization-tests.md) of your project.
* Explore the layout of multiplatform projects in [Understand Multiplatform project structure](multiplatform-discover-project.md#integration-with-tests).
* Try other multiplatform testing frameworks:
  * [TestBalloon](https://infix-de.github.io/testBalloon/latest/) supports all Kotlin Multiplatform targets,
    [Kotlin Power Assert](https://kotlinlang.org/docs/power-assert.html), and other assertion libraries.
  * [Kotest](https://kotest.io/) lets you write tests in different styles and supports
    [data-driven](https://kotest.io/docs/framework/datatesting/data-driven-testing.html)
    and [property-based](https://kotest.io/docs/proptest/property-based-testing.html) testing.
