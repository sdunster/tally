import XCTest

/// Getting into a first unit, each way there is, ending with the apps open and working.
final class OnboardingTests: TallyTestCase {
  func testCreateAUnit() async throws {
    try await signInWithNoUnit(name: "Casey Nguyen", email: "casey@example.com")
    try await step("Create a unit") {
      button("Create a unit").tap()
      type("Kiama Unit", into: "Unit name")
      button("Create unit").tap()
    }
    try await checkOnboardingClosed()
    try await checkApps(unit: "Kiama Unit", equipment: nil, document: nil)
  }

  /// A simulator has no camera, so the code reaches the app as the link it holds, opened while
  /// the scanner is showing. That is how the iPhone's own Camera app hands one over.
  func testScanAJoinCode() async throws {
    let admin = try await UnitAdmin.withUnit(
      "Wollongong Unit", name: "Alex Morgan", email: "alex@example.com", equipment: "Wollongong 56",
      document: "Storm briefing")
    try await signInWithNoUnit(name: "Sam Taylor", email: "sam@example.com")
    try await step("Open the scanner") {
      button("Scan a QR code").tap()
      _ = text("Point the camera at the QR code")
    }
    try await step("Scan the code Alex shows") {
      let code = try await admin.makeJoinCode()
      openLink("tally://join?token=\(code)")
      _ = text("Join Wollongong Unit?")
    }
    try await step("Join") { button("Join unit").tap() }
    try await checkOnboardingClosed()
    try await checkApps(unit: "Wollongong Unit", equipment: "Wollongong 56", document: "Storm briefing")
  }

  func testRequestToJoin() async throws {
    let admin = try await UnitAdmin.withUnit(
      "Shellharbour Unit", name: "Jo Reid", email: "jo@example.com", equipment: "Shellharbour 41",
      document: "Radio guide")
    try await signInWithNoUnit(name: "Robin Lee", email: "robin@example.com")
    try await step("Ask to join") {
      button("Request to join a unit").tap()
      type("Shell", into: "Search units by name")
      button("Request to join Shellharbour Unit").tap()
      _ = text("Requested")
    }
    try await step("Wait for approval") {
      button("Waiting for approval").tap()
      _ = text("An admin of each unit has been told")
      _ = text("Shellharbour Unit")
    }
    try await step("Jo approves while Tally is in the background") {
      XCUIDevice.shared.press(.home)
      try await Task.sleep(for: .seconds(1))
      try await admin.approveRequest(from: "robin@example.com")
      app.activate()
    }
    try await checkOnboardingClosed()
    try await checkApps(unit: "Shellharbour Unit", equipment: "Shellharbour 41", document: "Radio guide")
  }
}
