import { createModel } from 'model-reaction';
import { ValidationRules } from 'model-reaction/validation';

interface Form {
  name: string;
  email: string;
  submitStatus: string;
}

// 创建模型
const formModel = createModel<Form>({
  name: {
    type: 'string',
    validator: [ValidationRules.required],
    default: ''
  },
  email: {
    type: 'string',
    validator: [ValidationRules.required, ValidationRules.email],
    default: ''
  },
  submitStatus: {
    type: 'string',
    default: 'idle'
  }
});

// 运行示例
async function runExample() {
  console.log('=== 事件监听示例 ===');

  const unsubscribe: Array<() => void> = [];

  try {
    unsubscribe.push(formModel.on('field:change', (data) => {
      console.log(`字段变更: ${data.field}, 新值: ${data.value}`);
      if (data.field === 'submitStatus') {
        console.log(`表单状态变更为: ${data.value}`);
      }
    }));
    unsubscribe.push(formModel.on('validation:complete', (data) => {
      console.log(`验证完成: ${data.isValid ? '通过' : '失败'}`);
    }));

    // 设置字段值
    await formModel.setField('name', 'John Doe');
    await formModel.setField('email', 'john.doe@example.com');

    // 验证表单
    const valid = await formModel.validateAll();
    if (valid) {
      // 后续写入单独等待；模型校验通过不代表服务端已接受提交。
      await formModel.setField('submitStatus', 'validated');
    }
  } finally {
    unsubscribe.forEach((off) => off());
    formModel.dispose();
  }
}

void runExample().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
