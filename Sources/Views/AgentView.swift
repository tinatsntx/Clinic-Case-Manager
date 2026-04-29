import SwiftData
import SwiftUI

struct AgentView: View {
    @Environment(\.modelContext) private var modelContext
    @State private var input: String = ""
    @State private var isSending: Bool = false
    @State private var messages: [ChatMessage] = [
        .assistant("Hi! I can search cases/tasks/patients/doctors and create tasks, notes, and appointments. Try one of the quick prompts below.")
    ]

    @ObservedObject var agent: RuleBasedAgentService
    @Query private var allPatients: [Patient]

    private let quickPrompts: [String] = [
        "search case CN870254-1",
        "find doctor PHU TRAN",
        "follow up with DOE J 1234 in 3 days about lab results",
        "create task call DOE J 1234 tomorrow",
        "add note for DOE J 1234: discussed benefits application",
        "schedule appointment for DOE J 1234 on 2026-02-19 14:00 at Clinic A"
    ]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(quickPrompts, id: \.self) { prompt in
                            Button {
                                input = prompt
                            } label: {
                                Text(prompt)
                                    .font(.caption)
                                    .lineLimit(1)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 7)
                                    .background(ClinicVAColor.selectedField, in: Capsule())
                                    .foregroundStyle(ClinicVAColor.primaryBlue)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                }

                Divider()

                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 12) {
                            ForEach(messages) { msg in
                                ChatBubble(message: msg)
                            }
                            if isSending {
                                HStack(spacing: 8) {
                                    ProgressView()
                                        .controlSize(.small)
                                    Text("Agent is working...")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .padding(.leading, 8)
                            }
                        }
                        .padding()
                    }
                    .onChange(of: messages.count) { _ in
                        if let last = messages.last {
                            proxy.scrollTo(last.id, anchor: .bottom)
                        }
                    }
                }

                Divider()

                HStack(alignment: .bottom, spacing: 10) {
                    TextField("Type an instruction", text: $input, axis: .vertical)
                        .textFieldStyle(.roundedBorder)
                        .lineLimit(1...5)

                    Button {
                        submitInput()
                    } label: {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.title2)
                    }
                    .buttonStyle(.borderless)
                    .disabled(isSending || input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding()
            }
            .background(ClinicVAColor.background)
            .navigationTitle("Agent")
        }
    }

    private func submitInput() {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }

        messages.append(.user(text))
        input = ""
        isSending = true

        Task {
            let reply = await agent.respond(to: text, patients: allPatients, in: modelContext)
            messages.append(.assistant(reply))
            isSending = false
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
                    .background(message.role == .user ? ClinicVAColor.selectedField : ClinicVAColor.divider.opacity(0.45))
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
