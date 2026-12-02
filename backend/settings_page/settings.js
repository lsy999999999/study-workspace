"use strict";

const account = document.querySelector("#account");
const token = document.querySelector("#token");
const form = document.querySelector("#provider");
const fields = document.querySelector("#fields");
const bases = document.querySelector("#base-url");
const model = document.querySelector("#model");
const key = document.querySelector("#key");
const remove = document.querySelector("#remove");
const status = document.querySelector("#status");

async function request(method, currentToken, data) {
  const response = await fetch("/api/v1/model-settings", {
    method,
    headers: { Authorization: `Bearer ${currentToken}`, "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
    cache: "no-store",
  });
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) {
    throw new Error(response.status === 401 ? "ClueDesk Token 无效或已过期。" : result.detail);
  }
  return result;
}

function showSettings(config) {
  bases.replaceChildren(new Option("选择 API 地址", ""));
  for (const url of config.availableBaseUrls) bases.add(new Option(url, url));
  bases.value = config.availableBaseUrls.includes(config.baseUrl) ? config.baseUrl : "";
  model.value = config.model || "";
  key.value = "";
  remove.disabled = !config.configured;
}

token.addEventListener("input", () => {
  fields.disabled = true;
  bases.replaceChildren();
  form.reset();
  status.textContent = "";
});

async function perform(action, success) {
  const currentToken = token.value.trim().replace(/^Bearer\s+/i, "");
  const wasLocked = fields.disabled;
  token.disabled = true;
  account.querySelector("button").disabled = true;
  fields.disabled = true;
  status.textContent = "正在请求…";
  let unlocked = !wasLocked;
  try {
    const result = await action(currentToken);
    status.textContent = success(result);
    unlocked = true;
  } catch (error) {
    status.textContent = error.message || "请求失败，请重试。";
  } finally {
    token.disabled = false;
    account.querySelector("button").disabled = false;
    fields.disabled = !unlocked;
  }
}

account.addEventListener("submit", event => {
  event.preventDefault();
  perform(currentToken => request("GET", currentToken), config => {
    showSettings(config);
    return config.configured ? "已加载你的模型配置。" : "该账号尚未配置模型 API。";
  });
});

form.addEventListener("submit", event => {
  event.preventDefault();
  const config = { baseUrl: bases.value, model: model.value.trim(), apiKey: key.value };
  perform(currentToken => request("PUT", currentToken, config), saved => {
    showSettings(saved);
    return "已保存。新提问将使用你的模型配置。";
  });
});

remove.addEventListener("click", () => {
  if (!window.confirm("移除此账号的模型 API 配置？")) return;
  perform(currentToken => request("DELETE", currentToken), () => {
    bases.value = "";
    model.value = "";
    key.value = "";
    remove.disabled = true;
    return "已移除模型配置。";
  });
});
