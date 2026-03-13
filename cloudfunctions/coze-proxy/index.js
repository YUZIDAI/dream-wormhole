// cloudfunctions/coze-proxy/index.js - 整合版：云托管+动态令牌+兼容原有参数
const cloud = require('wx-server-sdk');
const axios = require('axios'); // 需确保云端已安装该依赖

// 初始化云开发环境
cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});


const CLOUD_HOST_DOMAIN = 'https://api.dreamwormhole.cloud'; // 你的云托管域名
const COZE_BOT_ID = '7555475919377367075'; // 复用原有Bot ID
// 初始令牌信息（替换为你的Coze凭证）
let accessToken = 'czu_hD0FJLUrnCUvNcLFTQ0qFRt9Yi8yFQMHocQXMgWIIHqox3IZBNt45ZmKkepq1VHlr';
let refreshToken = 'Dc1JTNqp6c0Ece7oD0lnsrCZfuotHVQCVA7TiZyKHGlvPKhHx6KWmR8pOUIoV7ujOVLWfurY';
let tokenExpires = Date.now() + 1765288048 * 1000; // 计算过期时间（当前时间+有效期）
// ----------------------------------------------------------------------------------

/**
 * 刷新Coze令牌（调用云托管的刷新接口）
 */
async function refreshAccessToken() {
  try {
    console.log('🔄 开始刷新Coze令牌');
    const res = await axios.post(`${CLOUD_HOST_DOMAIN}/refresh-token`, {
      refresh_token: refreshToken
    }, {
      headers: { 'Content-Type': 'application/json' }
    });

    // 更新令牌信息
    accessToken = res.data.access_token;
    refreshToken = res.data.refresh_token;
    tokenExpires = Date.now() + res.data.expires_in * 1000;
    console.log('✅ 令牌刷新成功，新有效期至:', new Date(tokenExpires).toLocaleString());
    return true;
  } catch (err) {
    console.error('❌ 令牌刷新失败:', err.message);
    console.error('刷新接口响应:', err.response?.data);
    throw new Error('令牌刷新失败：' + (err.response?.data?.msg || err.message));
  }
}

/**
 * 云函数主逻辑（兼容原有参数：message、conversationId）
 */
exports.main = async (event, context) => {
  const { message, conversationId } = event; // 保留原有参数接收方式

  try {
    console.log('☁️ 云函数开始处理Coze请求');
    console.log('📝 消息内容:', message);
    console.log('💬 会话ID:', conversationId || '新会话');

    // 检查令牌是否过期（提前5分钟刷新）
    if (Date.now() >= tokenExpires - 300000) {
      await refreshAccessToken();
    }

    // 构造请求数据（兼容原有格式）
    const requestData = {
      conversation_id: conversationId || 'chat-' + Date.now(),
      bot_id: COZE_BOT_ID,
      user: 'miniprogram_user',
      query: message,
      stream: false
    };
    console.log('📤 向云托管发送请求数据:', JSON.stringify(requestData));

    // 调用云托管代理接口，转发到Coze API
    const response = await axios.post(`${CLOUD_HOST_DOMAIN}/proxy/coze/chat`, requestData, {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    });

    console.log('✅ Coze API响应成功，状态码:', response.status);
    console.log('📦 响应数据预览:', JSON.stringify(response.data).substring(0, 500));

    // 处理Coze返回的业务错误（即使HTTP 200）
    if (response.data && response.data.code && response.data.code !== 0) {
      const errorMsg = response.data.msg || 'Coze API返回错误';
      console.error('❌ Coze业务错误码:', response.data.code, '消息:', errorMsg);
      
      // 补充错误提示（兼容原有逻辑）
      let detailedError = errorMsg;
      if (response.data.code === 4101) detailedError = '令牌无效，请检查云托管配置';
      if (response.data.code === 4102) detailedError = 'Bot ID无效，请确认COZE_BOT_ID';

      return {
        success: false,
        error: detailedError,
        code: response.data.code,
        details: response.data
      };
    }

    // 返回成功结果（兼容原有格式）
    return {
      success: true,
      data: response.data
    };

  } catch (error) {
    console.error('❌ 云函数处理失败:', error.message);
    console.error('🔴 错误详情:', {
      status: error.response?.status,
      response: error.response?.data,
      stack: error.stack
    });

    return {
      success: false,
      error: error.message || '请求失败',
      details: error.response?.data || ''
    };
  }
};