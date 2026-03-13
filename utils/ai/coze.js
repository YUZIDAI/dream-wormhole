// utils/coze.js - 整合版：通过云函数+云托管调用Coze API（兼容原有接口）

/**
 * 调用Coze智能体进行对话（核心函数，改为通过云函数转发）
 * @param {string} message - 用户消息
 * @param {string} [conversationId] - 会话ID（可选）
 * @returns {Promise} 返回AI响应（格式与原直接调用一致）
 */
function chatWithCoze(message, conversationId = null) {
  // 直接调用云函数coze-proxy，替代原有的直接API调用
  return callCloudFunction(message, conversationId);
}

/**
 * 调用云函数代理Coze API（核心转发逻辑）
 */
function callCloudFunction(message, conversationId) {
  return new Promise((resolve, reject) => {
    console.log('☁️ 调用云函数代理Coze API...');
    console.log('📝 消息:', message.substring(0, 50));
    console.log('💬 会话ID:', conversationId);
    
    wx.cloud.callFunction({
      name: 'coze-proxy', // 云函数名称，需与部署的一致
      data: {
        message: message,
        conversationId: conversationId || 'chat-' + Date.now()
      },
      success: (res) => {
        console.log('✅ 云函数调用成功');
        console.log('📦 云函数响应:', res);
        
        if (res.result && res.result.success && res.result.data) {
          const data = res.result.data;
          
          // 处理Coze API返回的错误码（即使HTTP成功）
          if (data.code && data.code !== 0) {
            const errorMsg = data.msg || data.message || 'Coze API返回错误';
            console.error('❌ Coze错误码:', data.code, '信息:', errorMsg);
            reject(new Error(errorMsg));
            return;
          }
          
          // 解析响应内容（兼容原代码支持的多种格式）
          let contentToResolve = null;
          
          // 格式1：v2接口的messages数组
          if (data.messages && Array.isArray(data.messages) && data.messages.length > 0) {
            const lastMessage = data.messages[data.messages.length - 1];
            contentToResolve = lastMessage.content || lastMessage.text || '';
          }
          // 格式2：直接返回content字段
          else if (data.content) {
            contentToResolve = data.content;
          }
          // 格式3：其他可能的字段（response/data）
          else if (data.response) {
            contentToResolve = data.response;
          } else if (data.data) {
            contentToResolve = data.data;
          }
          // 格式4：字符串直接返回
          else if (typeof data === 'string') {
            contentToResolve = data;
          }
          
          if (contentToResolve) {
            resolve({ content: contentToResolve });
          } else {
            console.error('❌ 无法识别Coze响应格式');
            reject(new Error('AI响应格式无法识别: ' + JSON.stringify(data).substring(0, 200)));
          }
        } else {
          console.error('❌ 云函数返回失败');
          reject(new Error('云函数调用失败: ' + (res.result?.error || JSON.stringify(res.result))));
        }
      },
      fail: (err) => {
        console.error('❌ 云函数调用失败');
        reject(new Error('云函数调用失败: ' + (err.errMsg || JSON.stringify(err))));
      }
    });
  });
}

/**
 * 分析梦境内容（保持原有逻辑，依赖chatWithCoze）
 * @param {string} dreamContent - 梦境内容
 * @param {boolean} [isShort=false] - 是否为短句分析
 * @returns {Promise} 返回分析结果（emotions/tags/planetType等）
 */
async function analyzeDream(dreamContent, isShort = false) {
  try {
    console.log('开始分析梦境:', dreamContent);
    console.log('是否为短句分析:', isShort);
    
    // 提示词逻辑完全保留（与原代码一致）
    const shortInstructions = isShort ? `
特别注意：这是一个非常简短的梦境描述，内容有限。请根据以下要求进行分析：
1. 情绪分析：即使是短句，也要尽可能提取核心情绪关键词，并根据语境推测情绪值
2. 关键词标签：从短句中提取1-2个最具代表性的关键词即可
3. 梦境类型：根据关键词进行合理推测
4. 解析内容：简洁明了地给出核心解析，无需详细展开

示例：如果梦境是"我飞起来了"，可以分析为：
- 情绪：快乐(高)、兴奋(高)、压力(低)、焦虑(低)
- 标签：飞翔、自由
- 类型：飞翔星球
- 解析：飞翔梦境通常代表对自由的渴望和内心的解脱
` : '';
    
    const prompt = `请分析以下梦境内容，并返回JSON格式的结果。${shortInstructions}

要求：
1. 分析情绪指数（0-100的数值）：压力、快乐、焦虑、兴奋
2. 提取关键词标签（1-5个，根据内容长度调整，短句至少1个）
3. 判断梦境类型（从以下类型中选择一个）：
   - 飞翔星球（包含飞翔、飞行、天空、自由等）
   - 海洋星球（包含海洋、水、游泳、潜水等）
   - 森林星球（包含森林、树木、自然、动物等）
   - 迷宫星球（包含迷宫、迷失、寻找、困惑等）
   - 城市星球（包含城市、建筑、街道、人群等）
   - 奇幻星球（包含魔法、超能力、怪物、奇幻生物等）
   - 恐怖星球（包含恐惧、追逐、黑暗、危险等）
   - 童年星球（包含童年回忆、学校、玩耍等）

4. 提供专业的梦境解析（根据内容长度调整详细程度，短句要简洁但有价值）

请严格按照以下JSON格式返回，不要添加任何其他文字：
{
  "emotions": [
    {"name": "压力", "value": 数值},
    {"name": "快乐", "value": 数值},
    {"name": "焦虑", "value": 数值},
    {"name": "兴奋", "value": 数值}
  ],
  "tags": ["标签1", "标签2", "标签3"],
  "planetType": "星球类型名称",
  "interpretation": "梦境解析内容"
}

梦境内容：${dreamContent}`;

    // 调用chatWithCoze（已改为云函数转发）
    const response = await chatWithCoze(prompt);
    console.log('收到Coze分析响应:', response);
    
    if (!response || !response.content) {
      throw new Error('AI返回内容为空');
    }
    
    // 解析AI返回的JSON（逻辑与原代码一致）
    let content = response.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/); // 提取JSON部分
    if (jsonMatch) content = jsonMatch[0];
    
    const result = JSON.parse(content);
    
    // 验证返回格式
    if (!result.emotions || !result.tags || !result.planetType) {
      throw new Error('AI返回数据格式不正确');
    }
    
    console.log('梦境分析成功:', result);
    return result;
  } catch (error) {
    console.error('分析梦境失败:', error);
    throw error;
  }
}

/**
 * 仅获取梦境分类（轻量级，保持原有逻辑）
 * @param {string} dreamContent - 梦境内容
 * @returns {Promise} 返回分类结果（planetType）
 */
async function classifyDream(dreamContent) {
  try {
    const prompt = `请将以下梦境分类到以下类型之一（只返回类型名称，不要其他内容）：
- 飞翔星球
- 海洋星球
- 森林星球
- 迷宫星球
- 城市星球
- 奇幻星球
- 恐怖星球
- 童年星球

梦境内容：${dreamContent}`;

    // 调用chatWithCoze（已改为云函数转发）
    const response = await chatWithCoze(prompt);
    const planetType = response.content.trim();
    
    return { planetType };
  } catch (error) {
    console.error('分类梦境失败:', error);
    throw error;
  }
}

module.exports = {
  chatWithCoze,
  analyzeDream,
  classifyDream
};