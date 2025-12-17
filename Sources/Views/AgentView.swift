import SwiftUI
import SwiftData

struct AgentView: View {
    @Environment(\.modelContext) private var modelContext
    @State private var input: String = ""
    @State private var messages: [ChatMessage] = [
        .assistant("Hi! I'm your Clinic Case Manager Agent. Try: 'follow up with DOE J 1234 in 3 days about lab results'")
    ]

    @ObservedObject var agent: RuleBasedAgentService
    @Query private var allPatients: [Patient]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 12) {
                            ForEach(messages) { msg in
                                ChatBubble(message: msg)
                            }
                        }
                        .padding()
                    }
                    .onChange(of: messages.count) { _ in
                        if let last = messages.last { proxy.scrollTo(last.id, anchor: .bottom) }
                    }
                }

                Divider()

                HStack(alignment: .bottom) {
                    TextField("Type an instruction", text: $input, axis: .vertical)
                        .textFieldStyle(.roundedBorder)
                        .lineLimit(1...5)
                    Button {
                        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !text.isEmpty else { return }
                        messages.append(.user(text))
                        input = ""
                        Task {
                            let reply = await agent.respond(to: text, patients: allPatients, in: modelContext)
                            messages.append(.assistant(reply))
                        }
                    } label: {
                        Image(systemName: "arrow.up.circle.fill").font(.title2)
                    }
                    .buttonStyle(.borderless)
                }
                .padding()
            }
            .navigationTitle("Agent")
        }
    }
}

struct ChatBubble: View {
    let message: ChatMessage
    var body: some View {
        HStack {
            if message.role == .assistant { Spacer().frame(width: 24) }
            VStack(alignment: .leading) {
                Text(message.text)
                    .padding(12)
                    .background(message.role == .user ? Color.blue.opacity(0.15) : Color.gray.opacity(0.15))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
            }
            if message.role == .user { Spacer().frame(width: 24) }
        }
        .frame(maxWidth: .infinity, alignment: message.role == .user ? .trailing : .leading)
        .id(message.id)
    }
}

struct ChatMessage: Identifiable, Hashable {
    enum Role { case user, assistant }
    let id = UUID()
    let role: Role
    let text: String

    static func user(_ t: String) -> ChatMessage { .init(role: .user, text: t) }
    static func assistant(_ t: String) -> ChatMessage { .init(role: .assistant, text: t) }
}

