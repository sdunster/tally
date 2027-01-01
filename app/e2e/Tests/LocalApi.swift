import CryptoKit
import Foundation

/// The API `run.sh` starts on this computer. The simulator shares its network.
enum LocalApi {
  static let url = URL(string: "http://localhost:8000/")!
  static let redirectUri = "tally://oauth/callback"

  struct Failure: Error, CustomStringConvertible {
    let description: String
  }

  static func graphql(_ query: String, _ variables: [String: Any] = [:], token: String? = nil) async throws
    -> [String: Any]
  {
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
    request.httpBody = try JSONSerialization.data(withJSONObject: ["query": query, "variables": variables])
    let reply = try await json(request)
    guard reply["errors"] == nil, let data = reply["data"] as? [String: Any] else {
      throw Failure(description: "\(query.prefix(80)): \(reply)")
    }
    return data
  }

  static func json(_ request: URLRequest) async throws -> [String: Any] {
    let (data, _) = try await URLSession.shared.data(for: request)
    guard let reply = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      throw Failure(description: "Not a JSON object: \(String(decoding: data, as: UTF8.self))")
    }
    return reply
  }

  /// The sign-in code just emailed to `email`, which the local API keeps instead of sending.
  static func signInCode(for email: String) async throws -> String {
    for _ in 0..<40 {
      let status = try await json(URLRequest(url: url.appending(path: "dev/status")))
      if let mail = status["lastMail"] as? String, mail.hasPrefix("To: \(email)\n"),
        let code = mail.firstMatch(of: #/\b\d{6}\b/#)
      {
        return String(code.output)
      }
      try await Task.sleep(for: .milliseconds(250))
    }
    throw Failure(description: "No sign-in code was emailed to \(email)")
  }
}

/// Someone else: the Admin of a unit, using Tally on another device. Everything goes through the
/// API as the app does it, signing in with an emailed code included.
struct UnitAdmin {
  let name: String
  let unitName: String
  let unitId: String
  private let token: String

  /// Signs up and makes a unit, with an equipment item and a document in it.
  static func withUnit(_ unitName: String, name: String, email: String, equipment: String, document: String)
    async throws -> UnitAdmin
  {
    let token = try await signIn(email)
    let onboarding = try await LocalApi.graphql(
      "{ tallyViewer { onboarding { instance { id } } } }", token: token)
    guard let viewer = onboarding["tallyViewer"] as? [String: Any],
      let instance = (viewer["onboarding"] as? [[String: Any]])?.first?["instance"] as? [String: Any],
      let instanceId = instance["id"] as? String
    else { throw LocalApi.Failure(description: "No instance accepts \(email): \(onboarding)") }

    _ = try await LocalApi.graphql(
      "mutation($i: ID!, $n: String!) { createMyPerson(instanceId: $i, name: $n) { id } }",
      ["i": instanceId, "n": name], token: token)
    let made = try await LocalApi.graphql(
      "mutation($i: ID!, $n: String!) { createMyLocation(instanceId: $i, name: $n) { id } }",
      ["i": instanceId, "n": unitName], token: token)
    guard let unitId = (made["createMyLocation"] as? [String: Any])?["id"] as? String else {
      throw LocalApi.Failure(description: "No unit was made: \(made)")
    }
    _ = try await LocalApi.graphql(
      "mutation($l: ID!, $n: String!) { createEquipment(locationId: $l, type: VEHICLE, name: $n) { id } }",
      ["l": unitId, "n": equipment], token: token)
    _ = try await LocalApi.graphql(
      "mutation($l: ID!, $n: String!) { createDocument(locationId: $l, title: $n, content: \"Hello\") { id } }",
      ["l": unitId, "n": document], token: token)
    return UnitAdmin(name: name, unitName: unitName, unitId: unitId, token: token)
  }

  /// Shows a join code. Returns its token, which the QR code's link ends in.
  func makeJoinCode() async throws -> String {
    let data = try await LocalApi.graphql(
      "mutation($l: ID!) { createLocationJoinCode(locationId: $l) { url } }", ["l": unitId], token: token)
    guard let link = (data["createLocationJoinCode"] as? [String: Any])?["url"] as? String,
      let code = URL(string: link)?.fragment()
    else { throw LocalApi.Failure(description: "No join code: \(data)") }
    return code
  }

  /// Approves the request from `email`, which must be waiting.
  func approveRequest(from email: String) async throws {
    let data = try await LocalApi.graphql(
      "query($l: ID!) { tallyLocation(id: $l) { joinRequests { personId email } } }", ["l": unitId], token: token)
    let requests = (data["tallyLocation"] as? [String: Any])?["joinRequests"] as? [[String: Any]] ?? []
    guard let person = requests.first(where: { $0["email"] as? String == email })?["personId"] as? String else {
      throw LocalApi.Failure(description: "No request from \(email) is waiting: \(requests)")
    }
    _ = try await LocalApi.graphql(
      "mutation($l: ID!, $p: ID!) { approveJoinRequest(locationId: $l, personId: $p) }",
      ["l": unitId, "p": person], token: token)
  }

  /// What the QR code on a vehicle opens, for the one type of equipment the database starts with.
  func readinessLink(callSign: String) async throws -> String {
    let data = try await LocalApi.graphql(
      "{ readinessClasses(instanceId: \"nsw-ses\") { id } }", token: token)
    guard let id = (data["readinessClasses"] as? [[String: Any]])?.first?["id"] as? String else {
      throw LocalApi.Failure(description: "No readiness checks: \(data)")
    }
    return "tally://readiness/\(id)?id=\(callSign)"
  }

  private static func signIn(_ email: String) async throws -> String {
    let verifier = (UUID().uuidString + UUID().uuidString).replacingOccurrences(of: "-", with: "")
    let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
    _ = try await LocalApi.graphql(
      "mutation($e: String!) { requestTallySignInCode(email: $e, turnstileToken: \"\") }", ["e": email])
    let signedIn = try await LocalApi.graphql(
      """
      mutation($e: String!, $c: String!, $r: TallyAuthorizationInput!) {
        completeTallySignIn(email: $e, code: $c, request: $r)
      }
      """,
      [
        "e": email, "c": try await LocalApi.signInCode(for: email),
        "r": [
          "clientId": "tally", "redirectUri": LocalApi.redirectUri, "codeChallenge": challenge,
          "codeChallengeMethod": "S256", "scope": "seslogin",
        ],
      ])
    guard let back = signedIn["completeTallySignIn"] as? String,
      let code = URLComponents(string: back)?.queryItems?.first(where: { $0.name == "code" })?.value
    else { throw LocalApi.Failure(description: "No authorization code: \(signedIn)") }

    var form = URLComponents()
    form.queryItems = [
      .init(name: "grant_type", value: "authorization_code"), .init(name: "client_id", value: "tally"),
      .init(name: "redirect_uri", value: LocalApi.redirectUri), .init(name: "code", value: code),
      .init(name: "code_verifier", value: verifier),
    ]
    var request = URLRequest(url: LocalApi.url.appending(path: "oauth/token"))
    request.httpMethod = "POST"
    request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
    request.httpBody = form.percentEncodedQuery.map { Data($0.utf8) }
    let reply = try await LocalApi.json(request)
    guard let token = reply["access_token"] as? String else {
      throw LocalApi.Failure(description: "No access token: \(reply)")
    }
    return token
  }
}
