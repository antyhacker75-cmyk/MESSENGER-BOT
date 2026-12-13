const axios = require("axios");

const API_URL = process.env.R3NZAI_API_URL || "https://r3nzai.vercel.app/api/chat";
const API_KEY = process.env.R3NZAI_API_KEY || "";
const MAX_HISTORY = 12;
const conversations = new Map();

function getHistory(userID) {
    if (!conversations.has(userID))
        conversations.set(userID, []);
    return conversations.get(userID);
}

function extractAnswer(data) {
    return data?.answer
        || data?.response
        || data?.message?.content
        || data?.choices?.[0]?.message?.content
        || data?.data?.answer
        || data?.data?.response
        || data?.data?.choices?.[0]?.message?.content
        || null;
}

module.exports = {
    config: {
        name: "allmodel",
        aliases: ["allmodels", "r3nzai"],
        version: "1.0.0",
        author: "Astro Renz",
        countDown: 3,
        role: 0,
        shortDescription: "Chat with R3NZ-AI",
        longDescription: "Chat with the R3NZ-AI backend. Model and global system prompt are controlled by the connected R3NZ-AI service.",
        category: "AI",
        guide: "{pn} <question>\n{pn} clear"
    },

    onStart: async function ({ api, event, args }) {
        const query = args.join(" ").trim();
        const userID = String(event.senderID || event.threadID);

        if (!query) {
            return api.sendMessage(
                "🤖 R3NZ-AI\n\nUsage: $allmodel <your question>\nClear conversation: $allmodel clear\n\nThe active model and system prompt are managed by the R3NZ-AI backend.",
                event.threadID,
                event.messageID
            );
        }

        if (/^(clear|reset)$/i.test(query)) {
            conversations.delete(userID);
            return api.sendMessage("✅ Your R3NZ-AI conversation history has been cleared.", event.threadID, event.messageID);
        }

        return this.handleChat(api, event, query, userID);
    },

    onReply: async function ({ api, event, Reply }) {
        const query = String(event.body || "").trim();
        if (!query) return;
        const userID = String(Reply?.author || event.senderID || event.threadID);
        return this.handleChat(api, event, query, userID);
    },

    handleChat: async function (api, event, query, userID) {
        const { threadID, messageID } = event;
        const history = getHistory(userID);
        const messages = [...history, { role: "user", content: query }];

        api.setMessageReaction("⏳", messageID, () => {}, true);

        try {
            const headers = { "Content-Type": "application/json" };
            if (API_KEY)
                headers.Authorization = `Bearer ${API_KEY}`;

            const response = await axios.post(API_URL, {
                message: query,
                query,
                userId: userID,
                threadId: String(threadID),
                source: "messenger",
                messages
            }, {
                headers,
                timeout: 60000,
                validateStatus: status => status >= 200 && status < 500
            });

            if (response.status === 401 || response.status === 403)
                throw new Error("R3NZ-AI rejected the request. Check the API authentication settings.");
            if (response.status === 404)
                throw new Error("The R3NZ-AI chat API route was not found. Set R3NZAI_API_URL to the external chat endpoint.");
            if (response.status >= 400)
                throw new Error(response.data?.error || `R3NZ-AI returned HTTP ${response.status}`);

            const answer = extractAnswer(response.data);
            if (!answer)
                throw new Error("The API responded, but no answer was found in its response.");

            history.push(
                { role: "user", content: query },
                { role: "assistant", content: String(answer) }
            );
            if (history.length > MAX_HISTORY)
                history.splice(0, history.length - MAX_HISTORY);

            api.setMessageReaction("✅", messageID, () => {}, true);
            return api.sendMessage(
                `❖ R3NZ-AI ❖\n━━━━━━━━━━━━━━━━━━\n${String(answer)}`,
                threadID,
                (err, info) => {
                    if (!err && info?.messageID) {
                        global.GoatBot.onReply.set(info.messageID, {
                            commandName: this.config.name,
                            messageID: info.messageID,
                            author: userID
                        });
                    }
                },
                messageID
            );
        }
        catch (error) {
            api.setMessageReaction("❌", messageID, () => {}, true);
            const detail = error.response?.data?.error || error.message || "Unknown connection error";
            return api.sendMessage(
                `✕ R3NZ-AI connection failed.\n${detail}\n\nCheck R3NZAI_API_URL and API authentication.`,
                threadID,
                messageID
            );
        }
    }
};
