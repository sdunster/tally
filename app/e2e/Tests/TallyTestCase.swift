import XCTest

/// What the tests share: driving Tally as someone new to it.
@MainActor
class TallyTestCase: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "com.sdunster.tally")
  private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  // Seconds to wait after each step, so a person can follow along (`run.sh --slow`).
  private let pause = Double(ProcessInfo.processInfo.environment["E2E_PAUSE"] ?? "") ?? 0

  override func setUp() async throws {
    continueAfterFailure = false
  }

  func step<T>(_ name: String, _ body: () async throws -> T) async throws -> T {
    print("E2E step: \(name)")
    let result = try await body()
    if pause > 0 { try await Task.sleep(for: .seconds(pause)) }
    return result
  }

  func find(
    _ element: XCUIElement, _ what: String, timeout: TimeInterval = 20, file: StaticString = #filePath,
    line: UInt = #line
  ) -> XCUIElement {
    XCTAssertTrue(element.waitForExistence(timeout: timeout), "Can’t see \(what)", file: file, line: line)
    return element
  }

  func button(_ label: String, timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line)
    -> XCUIElement
  {
    find(
      app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch, "the button “\(label)”",
      timeout: timeout, file: file, line: line)
  }

  func text(_ label: String, timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line)
    -> XCUIElement
  {
    find(
      app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch, "the text “\(label)”",
      timeout: timeout, file: file, line: line)
  }

  /// Types into one of the app's own fields, a letter at a time: typed all at once, letters now
  /// and then go missing, as the app sets the field's text while more are arriving.
  func type(_ text: String, into label: String, file: StaticString = #filePath, line: UInt = #line) {
    let field = find(app.textFields[label].firstMatch, "the field “\(label)”", file: file, line: line)
    field.tap()
    for letter in text { field.typeText(String(letter)) }
    XCTAssertEqual(field.value as? String, text, file: file, line: line)
  }

  /// Opens a link as another app would. iOS may ask first.
  func openLink(_ link: String) {
    XCUIDevice.shared.system.open(URL(string: link)!)
    let open = springboard.buttons["Open"].firstMatch
    if open.waitForExistence(timeout: 3) { open.tap() }
  }

  /// Signs in on the local environment with an emailed code, then gives a name: the state of
  /// someone who has an account and no unit.
  func signInWithNoUnit(name: String, email: String) async throws {
    try await step("Open Tally and choose the local environment") {
      app.launch()
      find(app.descendants(matching: .any)["Local"].firstMatch, "the Local environment", timeout: 60).tap()
    }
    try await step("Sign in as \(email)") {
      button("Sign in via email/passkey").tap()
      // iOS asks before showing a sign-in page: “Tally” Wants to Use “localhost” to Sign In.
      find(springboard.buttons["Continue"].firstMatch, "iOS’s question about signing in").tap()

      let field = find(app.webViews.textFields.firstMatch, "the email field", timeout: 60)
      field.tap()
      // Return, as the keyboard covers the page's buttons.
      field.typeText(email + "\n")
      let code = try await LocalApi.signInCode(for: email)
      let codeField = find(app.webViews.textFields["6-digit code"].firstMatch, "the code field")
      codeField.tap()
      codeField.typeText(code + "\n")
      // Offered where the simulator can save a passkey.
      let notNow = app.webViews.buttons["Not now"].firstMatch
      if notNow.waitForExistence(timeout: 4) { notNow.tap() }
    }
    try await step("Give a name") {
      _ = text("Welcome to Tally", timeout: 30)
      type(name, into: "Your name")
      button("Continue").tap()
      _ = text("Join your unit")
    }
  }

  /// Checks that onboarding has gone and the apps have taken its place, and stays so.
  func checkOnboardingClosed() async throws {
    try await step("Onboarding closes") {
      _ = find(app.tabBars.firstMatch, "the tab bar", timeout: 30)
      // Long enough for a second redirect, or a screen left over it, to show itself.
      try await Task.sleep(for: .seconds(3))
      for leftover in ["Get started", "Join your unit", "Waiting for approval", "Create a unit", "Request to join",
        "Scan a QR code", "Tally got lost"]
      {
        XCTAssertFalse(app.staticTexts[leftover].exists, "“\(leftover)” is still there")
      }
      // Joining a first unit isn't adding another, which has its own welcome.
      XCTAssertFalse(app.staticTexts["You now belong to more than one unit."].exists)
      XCTAssertTrue(app.tabBars.firstMatch.isHittable, "Something covers the tab bar")
    }
  }

  /// Opens Contacts, Equipment and Documents, and checks each has loaded the unit's data.
  func checkApps(unit: String, equipment: String?, document: String?) async throws {
    try await step("Contacts") {
      find(app.tabBars.buttons["Contacts"].firstMatch, "the Contacts tab").tap()
      _ = text(unit)
      checkNoError()
    }
    try await step("Equipment") {
      find(app.tabBars.buttons["Equipment"].firstMatch, "the Equipment tab").tap()
      _ = button("Showing equipment at \(unit)")
      if let equipment { _ = button(equipment) } else { _ = text("No equipment yet") }
      checkNoError()
    }
    try await step("Documents") {
      find(app.tabBars.buttons["More"].firstMatch, "the More tab").tap()
      button("Documents").tap()
      _ = button("Showing all documents at \(unit)")
      if let document { _ = button("Open note \(document)") } else { _ = text("No documents yet") }
      checkNoError()
    }
  }

  /// What an app shows when it couldn't load, or is falling back to its offline copy.
  private func checkNoError(file: StaticString = #filePath, line: UInt = #line) {
    for sign in ["Try again", "You’re offline", "Couldn’t", "don’t belong to any units"] {
      let found = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", sign)).firstMatch
      XCTAssertFalse(found.exists, "An error is showing: \(found.exists ? found.label : "")", file: file, line: line)
    }
    XCTAssertFalse(app.alerts.firstMatch.exists, "An alert is showing", file: file, line: line)
  }
}
