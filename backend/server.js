const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

// Load .env variables
dotenv.config();

const { upload, uploadDir } = require("./middleware/upload");
const resourceRoutes = require("./routes/resources");

// Normal + Domain routes
const { router: normalProcessRoutes, processBranch } = require("./routes/normalProcess");
const { router: domainProcessRoutes } = require("./routes/domainProcess");

const app = express();
const PORT = process.env.PORT || 5050;

/* ---------------- Global Middlewares ---------------- */

app.use(
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true 
  })
);

app.use(express.json({ limit: "200mb" }));
app.use(express.urlencoded({ extended: true, limit: "200mb" }));

/* ---------------- Health Check ---------------- */

app.get("/", (req, res) => {
  res.send("Backend is running ✔");
});

/* ---------------- Register Routes ---------------- */

app.use(resourceRoutes);
app.use(normalProcessRoutes);
app.use(domainProcessRoutes);

/* ---------------- Domain Identification (PYTHON) ---------------- */

app.post("/find-domain", upload.single("dataset"), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const filePath = path.join(uploadDir, req.file.filename);
    const scriptPath = path.join(
      __dirname,
      "domain_identification/domain_identification.py"
    );
const pythonPath = process.env.PYTHON_PATH || "python3";

    console.log("🚀 [Domain Detection] Running python script...");

    const pythonProcess = spawn(pythonPath, [scriptPath, filePath]);

    let stdout = "";
    let stderr = "";

    pythonProcess.stdout.on("data", (data) => {
      stdout += data.toString();
    });

    // stderr is treated as LOGS, not failure
    pythonProcess.stderr.on("data", (data) => {
      const msg = data.toString().trim();
      console.log("🐍 [Python Log]:", msg);
      stderr += msg + "\n";
    });

    pythonProcess.on("close", (code) => {
      console.log("🐍 Raw Python Output:\n", stdout);

      // 1️⃣ Real python crash
      if (code !== 0) {
        return res.status(500).json({
          error: "Python execution failed",
          details: stderr || "Unknown python error",
        });
      }

      // 2️⃣ Parse python JSON
      try {
        const lastLine = stdout.trim().split("\n").pop();
        const result = JSON.parse(lastLine);

        // 3️⃣ Logical validation
        if (!result.final_domain) {
          return res.status(500).json({
            error: "Domain detection returned no result",
          });
        }

        return res.json(result); // ✅ SUCCESS (HTTP 200)
      } catch (err) {
        console.error("❌ JSON parse error:", err);
        return res.status(500).json({
          error: "Invalid response from domain detector",
          raw: stdout,
        });
      }
    });
  } catch (err) {
    console.error("❌ Domain Detection Error:", err);
    res.status(500).json({
      error: "Domain detection failed",
      details: err.message,
    });
}
});

/* ---------------- Run Configuration ---------------- */

app.post("/run-config", upload.single("dataset"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "Dataset file is required" });
    }

    let chainsRaw = req.body.chains;
    if (typeof chainsRaw === "string") {
      chainsRaw = JSON.parse(chainsRaw);
    }

    console.log("🚀 [RunConfig] Received Branches:", Object.keys(chainsRaw));

    const branchPromises = Object.entries(chainsRaw).map(
      async ([branchName, nodes]) => {
        console.log(
          `\n🌿 [Branch: ${branchName}] Processing ${nodes.length} nodes...`
        );

        const pList = [];
        const mList = [];
        const oList = [];

        nodes.forEach((step) => {
          const baseId = step.baseId || "";
          if (baseId.startsWith("n") || baseId.startsWith("p")) pList.push(baseId);
          else if (baseId.startsWith("m")) mList.push(baseId);
          else if (baseId.startsWith("o")) oList.push(baseId);
        });

        try {
          const result = await processBranch(
            branchName,
            req.file.path,
            pList,
            mList,
            oList
          );
return { branchName, status: "success", data: result };
        } catch (error) {
          console.error(`❌ [${branchName} FAILED] ${error.message}`);
          return { branchName, status: "error", error: error.message };
        }
      }
    );

    const resultsArray = await Promise.all(branchPromises);
    const finalResults = {};

    resultsArray.forEach((item) => {
      finalResults[item.branchName] =
        item.status === "success"
          ? item.data
          : {
              status: "failed",
              error: item.error,
              trainingResults: [],
              outputs: {},
            };
    });

    res.json({
      message: "Multi-Branch Pipeline Completed",
      outputs: finalResults,
      trainingResults: [],
      graph: {},
    });
  } catch (err) {
    console.error("❌ [RunConfig] Critical Error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        message: "Error processing configuration",
        details: err.message,
      });
    }
  }
});

/* ---------------- Start Server ---------------- */

app.listen(PORT, "0.0.0.0", () => {
  console.log(`✅ Backend running on port ${PORT}`);
});