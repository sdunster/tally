import XCTest

/// Checking a vehicle, from the QR code on it to submitting what was found.
final class ReadinessTests: TallyTestCase {
  func testCheckAVehicle() async throws {
    let admin = try await UnitAdmin.withUnit(
      "Gerringong Unit", name: "Pat Quinn", email: "pat@example.com", equipment: "Gerringong 12",
      document: "Keys")
    try await signInWithNoUnit(name: "Jamie Fox", email: "jamie@example.com")
    try await step("Join a unit") {
      openLink("tally://join?token=\(try await admin.makeJoinCode())")
      button("Join unit").tap()
    }
    try await checkOnboardingClosed()

    try await step("Scan the code on the vehicle") {
      openLink(try await admin.readinessLink(callSign: "SES59S"))
      XCTAssertEqual(find(app.textFields["Call sign"].firstMatch, "the call sign").value as? String, "SES59S")
      button("Operational Readiness Check").tap()
    }
    try await step("Share its location") {
      _ = text("Where is the vehicle?")
      button("Next").tap()
      _ = text("Answer the question to go on.")
      button("Share my location").tap()
      _ = text("Your location is added")
      button("Next").tap()
    }
    try await step("Report a problem with a photo") {
      _ = text("Park somewhere safe")
      button("Report a problem").tap()
      let field = find(app.textViews.firstMatch, "the problem field")
      field.typeText("Oil on the floor\n")
      button("Add a photo or video").tap()
      // The sheet's labels start with their icon's character.
      let library = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Choose from your library'"))
      find(library.firstMatch, "the choice of the library").tap()
      let photo = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo'")).firstMatch
      find(photo, "a photo to choose").tap()
      find(app.buttons["Add"].firstMatch, "the library’s Add button").tap()
      _ = find(app.buttons["Remove photo"].firstMatch, "the photo")
      button("Next").tap()
    }
    try await step("Go through the rest") {
      for at in 3...22 {
        _ = text("\(at) of 22")
        let half = app.descendants(matching: .any)["1/2"].firstMatch
        if half.exists {
          half.tap()
          _ = text("Please refuel")
        }
        let yes = app.descendants(matching: .any)["Yes"].firstMatch
        if yes.exists { yes.tap() }
        button("Next").tap()
      }
      _ = text("Summary")
    }
    try await step("Leave, and carry on from where it was") {
      app.navigationBars.buttons.firstMatch.tap()
      app.terminate()
      app.launch()
      find(app.tabBars.buttons["More"].firstMatch, "the More tab", timeout: 60).tap()
      button("Readiness").tap()
      button("Continue SES59S").tap()
    }
    try await step("Look over the summary and submit") {
      _ = text("1 problem found")
      let problem = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Oil on the floor'"))
      _ = find(problem.firstMatch, "the problem")
      button("Submit").tap()
      _ = text("Say whether it can stay online first.")
      find(app.descendants(matching: .any)["No"].firstMatch, "No").tap()
      button("Submit").tap()
      _ = text("has been submitted", timeout: 30)
      button("Done").tap()
      _ = text("WHAT ARE YOU CHECKING?")
      XCTAssertFalse(app.staticTexts["NOT SUBMITTED YET"].exists)
    }
  }
}
