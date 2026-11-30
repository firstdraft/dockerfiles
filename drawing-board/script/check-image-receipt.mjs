#!/usr/bin/env node

import childProcess from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {parseEnv} from "node:util";

const imageRoot = fileURLToPath(new URL("../image/", import.meta.url));
const receiptPath = imageRoot + "receipt.json";
const receipt = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
const requireSourceCommit = process.env.FIRSTDRAFT_REQUIRE_IMAGE_SOURCE_COMMIT;
const sha256Pattern = /^sha256:[0-9a-f]{64}$/;
const gitObjectPattern = /^[0-9a-f]{40}$/;
const required = (condition, message) => {
  if (!condition) {
    console.error(message);
    process.exit(1);
  }
};

required(receipt.format === "firstdraft.drawing-board-development-image/2", "The development-image receipt format changed.");
required([undefined, "0", "1"].includes(requireSourceCommit), "FIRSTDRAFT_REQUIRE_IMAGE_SOURCE_COMMIT must be 0, 1, or unset.");
required(receipt.source?.repository === "firstdraft/drawing-board", "The development-image receipt must name its source repository.");
required(gitObjectPattern.test(receipt.source?.commit ?? ""), "The development-image receipt must name one exact source commit.");
required(gitObjectPattern.test(receipt.source?.tree ?? ""), "The development-image receipt must name one exact source tree.");
required(receipt.recipe?.repository === "firstdraft/dockerfiles", "The image recipe must name its owning repository.");
required(gitObjectPattern.test(receipt.recipe?.commit ?? ""), "The image recipe must name the exact action revision.");
required(gitObjectPattern.test(receipt.recipe?.tree ?? ""), "The image recipe must name the exact source tree.");
const workflowPath = ".github/workflows/devcontainer-image.yml";
const recipePaths = [
  "drawing-board/image/Dockerfile",
  "drawing-board/image/.devcontainer.json",
  "drawing-board/image/.devcontainer-lock.json",
  "drawing-board/image/action.yml",
  "drawing-board/image/verify/action.yml",
  "drawing-board/script/devcontainer-image-smoke",
];
const expectedInputPaths = [workflowPath, ...recipePaths].sort();
required(JSON.stringify(Object.keys(receipt.inputs ?? {}).sort()) === JSON.stringify(expectedInputPaths), "The development-image receipt must bind the exact reviewed source inputs.");
for (const inputHash of Object.values(receipt.inputs)) {
  required(/^[0-9a-f]{64}$/.test(inputHash), "Each image input needs a SHA-256 digest.");
}

required(receipt.publication?.package === "ghcr.io/firstdraft/drawing-board-workspace", "The receipt must use the corrected workspace-image package.");
required(Number.isSafeInteger(receipt.publication?.workflow_run) && receipt.publication.workflow_run > 0, "The receipt must bind one workflow run.");
required(Number.isSafeInteger(receipt.publication?.workflow_attempt) && receipt.publication.workflow_attempt > 0, "The receipt must identify the successful workflow attempt.");
required(Number.isSafeInteger(receipt.publication?.build_job) && receipt.publication.build_job > 0, "The receipt must bind one build job.");
required(Number.isSafeInteger(receipt.publication?.verify_job) && receipt.publication.verify_job > 0, "The receipt must bind one verification job.");
required(sha256Pattern.test(receipt.publication?.manifest ?? ""), "The receipt must bind one immutable image index.");
const platformDigests = receipt.publication?.platforms ?? {};
required(JSON.stringify(Object.keys(platformDigests).sort()) === JSON.stringify(["linux/amd64", "linux/arm64"]), "The receipt must bind exactly the supported image platforms.");
for (const digest of Object.values(platformDigests)) required(sha256Pattern.test(digest), "Every platform must use an immutable image digest.");
required(new Set([receipt.publication.manifest, ...Object.values(platformDigests)]).size === 3, "The image index and platform manifests must be distinct.");
required(["private", "public"].includes(receipt.publication?.visibility), "The receipt must name the observed package visibility.");
required(["not_yet_observed", "passed"].includes(receipt.publication?.anonymous_pull), "The receipt must name the anonymous-pull observation state.");
required(["not_yet_observed", "passed"].includes(receipt.publication?.comparison_codespace), "The receipt must name the comparison-Codespace observation state.");

const platforms = receipt.verification?.platforms ?? {};
required(JSON.stringify(Object.keys(platforms["linux/amd64"] ?? {}).sort()) === JSON.stringify([
  "locked_feature_ids_present_once_in_metadata",
  "no_command_stays_running",
  "official_sshd_feature_starts_key_only_listener",
  "pg_dump_major",
  "postgresql_client",
  "psql_major",
  "ruby",
].sort()), "The amd64 verification receipt must contain the exact maintained-image observations.");
required(platforms["linux/amd64"]?.locked_feature_ids_present_once_in_metadata === true, "The amd64 locked-Feature-ID metadata check must be retained.");
required(platforms["linux/amd64"]?.official_sshd_feature_starts_key_only_listener === true, "The amd64 maintained-SSH lifecycle check must be retained.");
required(platforms["linux/amd64"]?.no_command_stays_running === true, "The amd64 default-command runtime check must be retained.");
required(/^18\.\d+$/.test(platforms["linux/amd64"]?.postgresql_client ?? ""), "The amd64 PostgreSQL client receipt must retain the observed 18.x release.");
required(platforms["linux/amd64"]?.psql_major === 18 && platforms["linux/amd64"]?.pg_dump_major === 18, "The amd64 PostgreSQL client tools must use major 18.");
required(JSON.stringify(Object.keys(platforms["linux/arm64"] ?? {}).sort()) === JSON.stringify([
  "locked_feature_ids_present_once_in_metadata",
  "runtime",
].sort()), "The arm64 verification receipt must contain the exact maintained-image observations.");
required(platforms["linux/arm64"]?.locked_feature_ids_present_once_in_metadata === true, "The arm64 locked-Feature-ID metadata check must be retained.");
required(["not_observed", "passed"].includes(platforms["linux/arm64"]?.runtime), "The receipt must name the arm64 runtime-observation state.");
required(/^[0-9a-f]{64}$/.test(receipt.verification?.workflow_log_sha256 ?? ""), "The receipt must bind the exact workflow log.");

required(JSON.stringify(Object.keys(receipt.policy?.ssh ?? {}).sort()) === JSON.stringify([
  "client_authentication",
  "image_layer_host_keys",
  "lifecycle",
  "root_login",
].sort()), "The receipt must bind the exact maintained SSH policy boundary.");
required(receipt.policy.ssh.lifecycle === "official_devcontainers_sshd_feature", "The receipt must retain the maintained SSH lifecycle owner.");
required(receipt.policy.ssh.image_layer_host_keys === "accepted_for_disposable_github_tunneled_development", "The receipt must retain the accepted image-layer host-key boundary.");
required(receipt.policy.ssh.client_authentication === "public_key_only", "The receipt must retain key-only client authentication.");
required(receipt.policy.ssh.root_login === "denied", "The receipt must retain denied SSH root login.");

required(receipt.rejected_predecessor?.required_visibility === "private_forever", "The rejected package must remain permanently private.");
const rejectedPackage = receipt.rejected_predecessor?.package;
const expectedRejectedPackage = ["ghcr.io/firstdraft", "drawing-board-devcontainer"].join("/");
required(rejectedPackage === expectedRejectedPackage, "The receipt must name the exact rejected package.");
required(receipt.rejected_predecessor?.reason === "Quarantined under the superseded per-container-host-key policy; it remains unapproved for consumption.", "The rejected-package reason must not restate the superseded categorical host-key policy.");
const trackedPaths = childProcess.execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
for (const path of trackedPaths) {
  if (path === ".devcontainer/image/receipt.json" || !fs.existsSync(path) || !fs.statSync(path).isFile()) continue;
  required(!fs.readFileSync(path).includes(rejectedPackage), `The rejected package must not be consumed from ${path}.`);
}

function hasSourceTree(repository, source) {
  const found = childProcess.spawnSync("git", ["-C", repository, "cat-file", "-e", `${source.commit}^{commit}`]);
  if (found.status !== 0) {
    required(requireSourceCommit !== "1", `Missing image source commit ${source.commit} in ${source.repository}.`);
    return false;
  }
  const tree = childProcess.execFileSync("git", ["-C", repository, "rev-parse", `${source.commit}^{tree}`], {encoding: "utf8"}).trim();
  required(tree === source.tree, `Image source tree mismatch in ${source.repository}.`);
  return true;
}

function checkInput(inputPath, bytes) {
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  required(digest === receipt.inputs[inputPath], `The image receipt does not match ${inputPath}.`);
}

if (hasSourceTree(".", receipt.source)) {
  const workflow = childProcess.execFileSync("git", ["show", `${receipt.source.commit}:${workflowPath}`]);
  checkInput(workflowPath, workflow);
  const actions = workflow.toString().split("\n").map((line) => line.trim());
  for (const action of ["image", "image/verify"]) {
    required(actions.includes(`- uses: firstdraft/dockerfiles/drawing-board/${action}@${receipt.recipe.commit}`),
      `The image workflow must bind ${action} to its recorded recipe.`);
  }
}

const stagedRecipe = path.resolve(imageRoot, "../published-recipe");
const recipeRepository = fs.existsSync(stagedRecipe) ? stagedRecipe : imageRoot;
const versions = parseEnv(fs.readFileSync(".devcontainer/agent-versions.env", "utf8"));
required(platforms["linux/amd64"].ruby === versions.FOUNDATION_RUBY_VERSION,
  "The template Ruby pin must match the installed Ruby verified in the published image.");
const comparison = receipt.verification?.comparison_codespace;
required(comparison?.prebuild === false && gitObjectPattern.test(comparison?.commit ?? ""),
  "The image comparison must identify the template commit tested in a fresh non-prebuilt Codespace.");
required(comparison.ruby === versions.FOUNDATION_RUBY_VERSION && comparison.node === versions.FOUNDATION_NODE_VERSION,
  "The template Ruby and Node pins must match the versions installed in the comparison Codespace.");
if (hasSourceTree(recipeRepository, receipt.recipe)) {
  for (const inputPath of recipePaths) {
    const bytes = childProcess.execFileSync("git", ["-C", recipeRepository, "show", `${receipt.recipe.commit}:${inputPath}`]);
    checkInput(inputPath, bytes);
    if (inputPath === "drawing-board/image/Dockerfile") {
      required(bytes.toString().split("\n").includes(`ARG RUBY_VERSION=${versions.FOUNDATION_RUBY_VERSION}`),
        "The template Ruby pin must match the Dockerfile of its published image.");
    }
    if (inputPath === "drawing-board/image/.devcontainer.json") {
      const nodeVersion = JSON.parse(bytes).features["ghcr.io/devcontainers/features/node:1"].version;
      required(nodeVersion === versions.FOUNDATION_NODE_VERSION, "The template Node pin must match its published image.");
    }
  }
}
console.log("Development image receipt contract passed.");
