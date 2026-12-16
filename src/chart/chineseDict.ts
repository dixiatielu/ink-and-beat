// Auto-generated Mandarin tone & pinyin-initial lexicon (macOS CoreFoundation MandarinLatin)
// paired with curated lyrical radical splits, semantic tags, feihualing sets, and corrupt glyphs.
// Zero runtime dependencies; lookup tables are indexed lazily on first call.

export type ToneNumber = 1 | 2 | 3 | 4;

export type SemanticTag = 'wind' | 'water' | 'mirror' | 'fall' | 'fire' | 'blade';

export interface CharSplit {
  structure: 'lr' | 'tb' | 'tri';
  parts: string[];
}

export const FEIHUA_THEMES = ['风', '月', '刃', '墨', '光', '夜', '花', '水', '霜', '心'] as const;
export type FeihuaTheme = (typeof FEIHUA_THEMES)[number];

/** Total simplified Chinese characters indexed in the tone/initial dictionary. */
export const DICT_CHAR_COUNT = 3993;

/**
 * GB2312 Level-1 (3,755 chars) plus common poetic/lyric Level-2 characters (3993 total).
 * All entries are single BMP code units aligned index-for-index with CHAR_INITIALS and CHAR_TONES.
 */
const CHAR_KEYS =
  '啊阿埃挨哎唉哀皑癌蔼矮艾碍爱隘鞍氨安俺按暗岸胺案肮昂盎凹敖熬翱袄傲奥懊澳芭捌扒叭吧笆八疤巴拔跋靶把耙坝霸罢爸白柏百摆佰败拜稗斑班搬扳般颁板版扮拌伴瓣半办绊邦帮梆' +
  '榜膀绑棒磅蚌镑傍谤苞胞包褒剥薄雹保堡饱宝抱报暴豹鲍爆杯碑悲卑北辈背贝钡倍狈备惫焙被奔苯本笨崩绷甭泵蹦迸逼鼻比鄙笔彼碧蓖蔽毕毙毖币庇痹闭敝弊必辟壁臂避陛鞭边编贬扁' +
  '便变卞辨辩辫遍标彪膘表鳖憋别瘪彬斌濒滨宾摈兵冰柄丙秉饼炳病并玻菠播拨钵波博勃搏铂箔伯帛舶脖膊渤泊驳捕卜哺补埠不布步簿部怖擦猜裁材才财睬踩采彩菜蔡餐参蚕残惭惨灿苍' +
  '舱仓沧藏操糙槽曹草厕策侧册测层蹭插叉茬茶查碴搽察岔差诧拆柴豺搀掺蝉馋谗缠铲产阐颤昌猖场尝常长偿肠厂敞畅唱倡超抄钞朝嘲潮巢吵炒车扯撤掣彻澈郴臣辰尘晨忱沉陈趁衬撑称' +
  '城橙成呈乘程惩澄诚承逞骋秤吃痴持匙池迟弛驰耻齿侈尺赤翅斥炽充冲虫崇宠抽酬畴踌稠愁筹仇绸瞅丑臭初出橱厨躇锄雏滁除楚础储矗搐触处揣川穿椽传船喘串疮窗幢床闯创吹炊捶锤' +
  '垂春椿醇唇淳纯蠢戳绰疵茨磁雌辞慈瓷词此刺赐次聪葱囱匆从丛凑粗醋簇促蹿篡窜摧崔催脆瘁粹淬翠村存寸磋撮搓措挫错搭达答瘩打大呆歹傣戴带殆代贷袋待逮怠耽担丹单郸掸胆旦氮' +
  '但惮淡诞弹蛋当挡党荡档刀捣蹈倒岛祷导到稻悼道盗德得的蹬灯登等瞪凳邓堤低滴迪敌笛狄涤翟嫡抵底地蒂第帝弟递缔颠掂滇碘点典靛垫电佃甸店惦奠淀殿碉叼雕凋刁掉吊钓调跌爹碟' +
  '蝶迭谍叠丁盯叮钉顶鼎锭定订丢东冬董懂动栋侗恫冻洞兜抖斗陡豆逗痘都督毒犊独读堵睹赌杜镀肚度渡妒端短锻段断缎堆兑队对墩吨蹲敦顿囤钝盾遁掇哆多夺垛躲朵跺舵剁惰堕蛾峨鹅' +
  '俄额讹娥恶厄扼遏鄂饿恩而儿耳尔饵洱二贰发罚筏伐乏阀法珐藩帆番翻樊矾钒繁凡烦反返范贩犯饭泛坊芳方肪房防妨仿访纺放菲非啡飞肥匪诽吠肺废沸费芬酚吩氛分纷坟焚汾粉奋份忿' +
  '愤粪丰封枫蜂峰锋风疯烽逢冯缝讽奉凤佛否夫敷肤孵扶拂辐幅氟符伏俘服浮涪福袱弗甫抚辅俯釜斧脯腑府腐赴副覆赋复傅付阜父腹负富讣附妇缚咐噶嘎该改概钙盖溉干甘杆柑竿肝赶感' +
  '秆敢赣冈刚钢缸肛纲岗港杠篙皋高膏羔糕搞镐稿告哥歌搁戈鸽胳疙割革葛格蛤阁隔铬个各给根跟耕更庚羹埂耿梗工攻功恭龚供躬公宫弓巩汞拱贡共钩勾沟苟狗垢构购够辜菇咕箍估沽孤' +
  '姑鼓古蛊骨谷股故顾固雇刮瓜剐寡挂褂乖拐怪棺关官冠观管馆罐惯灌贯光广逛瑰规圭硅归龟闺轨鬼诡癸桂柜跪贵刽辊滚棍锅郭国果裹过哈骸孩海氦亥害骇酣憨邯韩含涵寒函喊罕翰撼捍' +
  '旱憾悍焊汗汉夯杭航壕嚎豪毫郝好耗号浩呵喝荷菏核禾和何合盒貉阂河涸赫褐鹤贺嘿黑痕很狠恨哼亨横衡恒轰哄烘虹鸿洪宏弘红喉侯猴吼厚候后呼乎忽瑚壶葫胡蝴狐糊湖弧虎唬护互沪' +
  '户花哗华猾滑画划化话槐徊怀淮坏欢环桓还缓换患唤痪豢焕涣宦幻荒慌黄磺蝗簧皇凰惶煌晃幌恍谎灰挥辉徽恢蛔回毁悔慧卉惠晦贿秽会烩汇讳诲绘荤昏婚魂浑混豁活伙火获或惑霍货祸' +
  '击圾基机畸稽积箕肌饥迹激讥鸡姬绩缉吉极棘辑籍集及急疾汲即嫉级挤几脊己蓟技冀季伎祭剂悸济寄寂计记既忌际妓继纪嘉枷夹佳家加荚颊贾甲钾假稼价架驾嫁歼监坚尖笺间煎兼肩艰' +
  '奸缄茧检柬碱硷拣捡简俭剪减荐槛鉴践贱见键箭件健舰剑饯渐溅涧建僵姜将浆江疆蒋桨奖讲匠酱降蕉椒礁焦胶交郊浇骄娇嚼搅铰矫侥脚狡角饺缴绞剿教酵轿较叫窖揭接皆秸街阶截劫节' +
  '桔杰捷睫竭洁结解姐戒藉芥界借介疥诫届巾筋斤金今津襟紧锦仅谨进靳晋禁近烬浸尽劲荆兢茎睛晶鲸京惊精粳经井警景颈静境敬镜径痉靖竟竞净炯窘揪究纠玖韭久灸九酒厩救旧臼舅咎' +
  '就疚鞠拘狙疽居驹菊局咀矩举沮聚拒据巨具距踞锯俱句惧炬剧捐鹃娟倦眷卷绢撅攫抉掘倔爵觉决诀绝均菌钧军君峻俊竣浚郡骏喀咖卡咯开揩楷凯慨刊堪勘坎砍看康慷糠扛抗亢炕考拷烤' +
  '靠坷苛柯棵磕颗科壳咳可渴克刻客课肯啃垦恳坑吭空恐孔控抠口扣寇枯哭窟苦酷库裤夸垮挎跨胯块筷侩快宽款匡筐狂框矿眶旷况亏盔岿窥葵奎魁傀馈愧溃坤昆捆困括扩廓阔垃拉喇蜡腊' +
  '辣啦莱来赖蓝婪栏拦篮阑兰澜谰揽览懒缆烂滥琅榔狼廊郎朗浪捞劳牢老佬姥酪烙涝勒乐雷镭蕾磊累儡垒擂肋类泪棱楞冷厘梨犁黎篱狸离漓理李里鲤礼莉荔吏栗丽厉励砾历利傈例俐痢立' +
  '粒沥隶力璃哩俩联莲连镰廉怜涟帘敛脸链恋炼练粮凉梁粱良两辆量晾亮谅撩聊僚疗燎寥辽潦了撂镣廖料列裂烈劣猎琳林磷霖临邻鳞淋凛赁吝拎玲菱零龄铃伶羚凌灵陵岭领另令溜琉榴硫' +
  '馏留刘瘤流柳六龙聋咙笼窿隆垄拢陇楼娄搂篓漏陋芦卢颅庐炉掳卤虏鲁麓碌露路赂鹿潞禄录陆戮驴吕铝侣旅履屡缕虑氯律率滤绿峦挛孪滦卵乱掠略抡轮伦仑沦纶论萝螺罗逻锣箩骡裸落' +
  '洛骆络妈麻玛码蚂马骂嘛吗埋买麦卖迈脉瞒馒蛮满蔓曼慢漫谩芒茫盲氓忙莽猫茅锚毛矛铆卯茂冒帽貌贸么玫枚梅酶霉煤没眉媒镁每美昧寐妹媚门闷们萌蒙檬盟锰猛梦孟眯醚靡糜迷谜弥' +
  '米秘觅泌蜜密幂棉眠绵冕免勉娩缅面苗描瞄藐秒渺庙妙蔑灭民抿皿敏悯闽明螟鸣铭名命谬摸摹蘑模膜磨摩魔抹末莫墨默沫漠寞陌谋牟某拇牡亩姆母墓暮幕募慕木目睦牧穆拿哪呐钠那娜' +
  '纳氖乃奶耐奈南男难囊挠脑恼闹淖呢馁内嫩能妮霓倪泥尼拟你匿腻逆溺蔫拈年碾撵捻念娘酿鸟尿捏聂孽啮镊镍涅您柠狞凝宁拧泞牛扭钮纽脓浓农弄奴努怒女暖虐疟挪懦糯诺哦欧鸥殴藕' +
  '呕偶沤啪趴爬帕怕琶拍排牌徘湃派攀潘盘磐盼畔判叛乓庞旁耪胖抛咆刨炮袍跑泡呸胚培裴赔陪配佩沛喷盆砰抨烹澎彭蓬棚硼篷膨朋鹏捧碰坯砒霹批披劈琵毗啤脾疲皮匹痞僻屁譬篇偏片' +
  '骗飘漂瓢票撇瞥拼频贫品聘乒坪苹萍平凭瓶评屏坡泼颇婆破魄迫粕剖扑铺仆莆葡菩蒲埔朴圃普浦谱曝瀑期欺栖戚妻七凄漆柒沏其棋奇歧畦崎脐齐旗祈祁骑起岂乞企启契砌器气迄弃汽泣' +
  '讫掐恰洽牵扦钎铅千迁签仟谦乾黔钱钳前潜遣浅谴堑嵌欠歉枪呛腔羌墙蔷强抢橇锹敲悄桥瞧乔侨巧鞘撬翘峭俏窍切茄且怯窃钦侵亲秦琴勤芹擒禽寝沁青轻氢倾卿清擎晴氰情顷请庆琼穷' +
  '秋丘邱球求囚酋泅趋区蛆曲躯屈驱渠取娶龋趣去圈颧权醛泉全痊拳犬券劝缺炔瘸却鹊榷确雀裙群然燃冉染瓤壤攘嚷让饶扰绕惹热壬仁人忍韧任认刃妊纫扔仍日戎茸蓉荣融熔溶容绒冗揉' +
  '柔肉茹蠕儒孺如辱乳汝入褥软阮蕊瑞锐闰润若弱撒洒萨腮鳃塞赛三叁伞散桑嗓丧搔骚扫嫂瑟色涩森僧莎砂杀刹沙纱傻啥煞筛晒珊苫杉山删煽衫闪陕擅赡膳善汕扇缮墒伤商赏晌上尚裳梢' +
  '捎稍烧芍勺韶少哨邵绍奢赊蛇舌舍赦摄射慑涉社设砷申呻伸身深娠绅神沈审婶甚肾慎渗声生甥牲升绳省盛剩胜圣师失狮施湿诗尸虱十石拾时什食蚀实识史矢使屎驶始式示士世柿事拭誓' +
  '逝势是嗜噬适仕侍释饰氏市恃室视试收手首守寿授售受瘦兽蔬枢梳殊抒输叔舒淑疏书赎孰熟薯暑曙署蜀黍鼠属术述树束戍竖墅庶数漱恕刷耍摔衰甩帅栓拴霜双爽谁水睡税吮瞬顺舜说硕' +
  '朔烁斯撕嘶思私司丝死肆寺嗣四伺似饲巳松耸怂颂送宋讼诵搜艘擞嗽苏酥俗素速粟僳塑溯宿诉肃酸蒜算虽隋随绥髓碎岁穗遂隧祟孙损笋蓑梭唆缩琐索锁所塌他它她塔獭挞蹋踏胎苔抬台' +
  '泰酞太态汰坍摊贪瘫滩坛檀痰潭谭谈坦毯袒碳探叹炭汤塘搪堂棠膛唐糖倘躺淌趟烫掏涛滔绦萄桃逃淘陶讨套特藤腾疼誊梯剔踢锑提题蹄啼体替嚏惕涕剃屉天添填田甜恬舔腆挑条迢眺跳' +
  '贴铁帖厅听烃汀廷停亭庭挺艇通桐酮瞳同铜彤童桶捅筒统痛偷投头透凸秃突图徒途涂屠土吐兔湍团推颓腿蜕褪退吞屯臀拖托脱鸵陀驮驼椭妥拓唾挖哇蛙洼娃瓦袜歪外豌弯湾玩顽丸烷完' +
  '碗挽晚皖惋宛婉万腕汪王亡枉网往旺望忘妄威巍微危韦违桅围唯惟为潍维苇萎委伟伪尾纬未蔚味畏胃喂魏位渭谓尉慰卫瘟温蚊文闻纹吻稳紊问嗡翁瓮挝蜗涡窝我斡卧握沃巫呜钨乌污诬' +
  '屋无芜梧吾吴毋武五捂午舞伍侮坞戊雾晤物勿务悟误昔熙析西硒矽晰嘻吸锡牺稀息希悉膝夕惜熄烯溪汐犀檄袭席习媳喜铣洗系隙戏细瞎虾匣霞辖暇峡侠狭下厦夏吓掀锨先仙鲜纤咸贤衔' +
  '舷闲涎弦嫌显险现献县腺馅羡宪陷限线相厢镶香箱襄湘乡翔祥详想响享项巷橡像向象萧硝霄削哮嚣销消宵淆晓小孝校肖啸笑效楔些歇蝎鞋协挟携邪斜胁谐写械卸蟹懈泄泻谢屑薪芯锌欣' +
  '辛新忻心信衅星腥猩惺兴刑型形邢行醒幸杏性姓兄凶胸匈汹雄熊休修羞朽嗅锈秀袖绣墟戌需虚嘘须徐许蓄酗叙旭序畜恤絮婿绪续轩喧宣悬旋玄选癣眩绚靴薛学穴雪血勋熏循旬询寻驯巡' +
  '殉汛训讯逊迅压押鸦鸭呀丫芽牙蚜崖衙涯雅哑亚讶焉咽阉烟淹盐严研蜒岩延言颜阎炎沿奄掩眼衍演艳堰燕厌砚雁唁彦焰宴谚验殃央鸯秧杨扬佯疡羊洋阳氧仰痒养样漾邀腰妖瑶摇尧遥窑' +
  '谣姚咬舀药要耀椰噎耶爷野冶也页掖业叶曳腋夜液一壹医揖铱依伊衣颐夷遗移仪胰疑沂宜姨彝椅蚁倚已乙矣以艺抑易邑屹亿役臆逸肄疫亦裔意毅忆义益溢诣议谊译异翼翌绎茵荫因殷音' +
  '阴姻吟银淫寅饮尹引隐印英樱婴鹰应缨莹萤营荧蝇迎赢盈影颖硬映哟拥佣臃痈庸雍踊蛹咏泳涌永恿勇用幽优悠忧尤由邮铀犹油游酉有友右佑釉诱又幼迂淤于盂榆虞愚舆余俞逾鱼愉渝渔' +
  '隅予娱雨与屿禹宇语羽玉域芋郁吁遇喻峪御愈欲狱育誉浴寓裕预豫驭鸳渊冤元垣袁原援辕园员圆猿源缘远苑愿怨院曰约越跃钥岳粤月悦阅耘云郧匀陨允运蕴酝晕韵孕匝砸杂栽哉灾宰载' +
  '再在咱攒暂赞赃脏葬遭糟凿藻枣早澡蚤躁噪造皂灶燥责择则泽贼怎增憎曾赠扎喳渣札轧铡闸眨栅榨咋乍炸诈摘斋宅窄债寨瞻毡詹粘沾盏斩辗崭展蘸栈占战站湛绽樟章彰漳张掌涨杖丈帐' +
  '账仗胀瘴障招昭找沼赵照罩兆肇召遮折哲蛰辙者锗蔗这浙珍斟真甄砧臻贞针侦枕疹诊震振镇阵蒸挣睁征狰争怔整拯正政帧症郑证芝枝支吱蜘知肢脂汁之织职直植殖执值侄址指止趾只旨' +
  '纸志挚掷至致置帜峙制智秩稚质炙痔滞治窒中盅忠钟衷终种肿重仲众舟周州洲诌粥轴肘帚咒皱宙昼骤珠株蛛朱猪诸诛逐竹烛煮拄瞩嘱主著柱助蛀贮铸筑住注祝驻抓爪拽专砖转撰赚篆桩' +
  '庄装妆撞壮状椎锥追赘坠缀谆准捉拙卓桌琢茁酌啄着灼浊兹咨资姿滋淄孜紫仔籽滓子自渍字鬃棕踪宗综总纵邹走奏揍租足卒族祖诅阻组钻纂嘴醉最罪尊遵昨左佐柞做作坐座绯飒飙曜禅' +
  '殇霁筝笙箫岚穹杳琥珀璀璨珑瑕眸睨胭靓炫曦晖皎绛绮缈缥潋滟溟漪瀚冽霰霭霏霆冥殒珏珩瑜瑾璇玑璎珞魅魇鸢鹭鸾鲲蛟蜃蜻蜓箜篌磬檐棂榭黛捺袂裾胧朦怅惘忡愕惚怆袅翩跹湮焱淼' +
  '鑫犇寰蓦霎渚羁仄阙阕萦徜徉咫蹉跎嶙峋峥嵘滂淅潺湲熠煜炜烨赭昕暝宸鹄隼枭莺桦榕槿芙荻葭榛薇茉栀昙臾颦靥鬓鬟钗簪镯玦铠戟弩镞镝镌镂鎏皓皙漩驿楫橹扉帷幔榻衾茗樽觞醺寤' +
  '谧邈迥倏睑哽喟帙纨缣玺钤琪琤琮铮锵铿铛铎鼙钲钹竽埙篪轸徵婀悱恻缱绻沓岖踯躅逶迤蜿昴氤氲缭旖旎槃潇谪逍镖旌幡麾锷弑偈梵裟袈螭麒骥骐骢骓骁骝嗯呒呗拗蹊';

/** Lowercase ASCII pinyin initial ('a'..'z') aligned with CHAR_KEYS. */
const CHAR_INITIALS =
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaabbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' +
  'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbpbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' +
  'bbbbbbbbbbbbbbbbbbbbcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc' +
  'ccccccccccccccccccccccccccccccccccccsccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc' +
  'cccccccccccccccccccccccccccccccccccccccccccccccccccccddddddddddddddddddddddddddddddddddddddddddddddd' +
  'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd' +
  'dddddddddddddddddddddddddddddddddddddeeeeeeeeeeeeeeeeeeeeeefffffffffffffffffffffffffffffffffffffffff' +
  'fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffpffffffffffffffffffffgggggggggggggggg' +
  'ggggggggggggggggggggggggggggggggghgggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggg' +
  'ggggggggggggggggggggggggggggggggggggggghhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh' +
  'hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh' +
  'hhhhhhhhhhhhhhhhhhhhjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj' +
  'jjjjjjjjjjjjjjkjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj' +
  'jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj' +
  'jjjjjjjjjjjjjjjkkkgkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk' +
  'kkkkkkkkkkkkkkklllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllll' +
  'llllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllll' +
  'lllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllllmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm' +
  'mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm' +
  'mmmmmmmmmmmmmmnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnooooo' +
  'oooppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp' +
  'pppppppppppppppppbpppppppqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq' +
  'qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqrrrrrrrrrrrrrrrrrr' +
  'rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrsssssssssssssssssssssssssscssssssssssssssssssssssssssssssss' +
  'ssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssss' +
  'sssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssscsssssssssssssssssssssssss' +
  'sssssssssssssssssssssssssssttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttt' +
  'tttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttttwwwwwwwwwwwwwwwww' +
  'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww' +
  'wwwxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxsxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' +
  'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxcxxxxxxxxx' +
  'xxxxxxxxxxxxxxxxxxxxxxxxxxyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy' +
  'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy' +
  'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyxyyyyyyyyyyyyyyyyyyyyyyyyy' +
  'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzczzzzzyzzzzzzzzzzzzzzzzzzzzzz' +
  'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz' +
  'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz' +
  'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzfsbycsjzsxlqyhpcclxmnyjxxhjjqmplymyhlxaftmyjh' +
  'yjxjylmyyllkjsqtkhqylxdnmjlmcwcehcnpxyymxbhmszjzqqycyzctlxzrpxcyyywyzxmcgsxyhrjfdjzwmztypybhczzjkjnz' +
  'djllhxxyjlfwmtqmzsxwmmjsjgkzwjxqqcczqkddpzbyxczzefcqqdqzzwywmyylynpxzxbjfhesjfsjcqjqczxlnfbaq';

/** Putonghua tone digit ('1'..'4', or '0' for neutral tone) aligned with CHAR_KEYS. */
const CHAR_TONES =
  '0111111223344441113444441241222344441111011112233444442333344411111133444444411133344444411111223333' +
  '4444441111344444444441334112444123333444444444444444444111334444444111311231111141133333441111112222' +
  '2222222123033444444411222233334411222341111211223444442411222222444122112222333411322322334441112222' +
  '3313444412222222441122222222223341120222233334444112231222222223341122222223334444111222341122341122' +
  '2112222314122222223444111122414441441114444412411144412203413344444443411111334444444413344133433344' +
  '4442201113444111222222233044444411133344444444441111144441122222111133444111334444441343444112222333' +
  '4444441344441444111144444111233344444222222244444412233334412222234111122222233444441112222333411112' +
  '3344444111111222344444111111111224344231111222222222222223333332333444444444444444442113444441111133' +
  '3341111113341111113334111111112222224443111411333111111111133344111334444111111113333334444113344134' +
  '1111133444413411111113333444443341123341223444411222222334444444441222222334441122222222222244441123' +
  '3411222111222222222344411122222222233444411222444422224122234444444441122222222333311111223344444444' +
  '4444111224123344444411111111114111141222222222222233334444444444444444444111111223333444441111111111' +
  '1133333333333434444444444444441111113333444111111111123333333333344444411111122222222223342444444411' +
  '1111133334444444341111111111133334444444444331113333334444444411111122333344444444444441114434122222' +
  '2222111114444441131113331113341112444333431111112133444433331113341344111344413444444413112444441111' +
  '2223444113444441134440224222222222333344222223412233344414223343324442232222222233333444444444444444' +
  '4444213222222223344442222234444412222222044444444422222222344122222222223344122222222342222223332233' +
  '4422222333344444444444233333334444442222344412222242222222344441233334002344442223444442222231222233' +
  '4444402222222223334444240222233441222222344444422233333422233344442333332222244122222223444444442233' +
  '3333444444444423444443334422222334403442122223344441123334243414444442222224233322242343344244421113' +
  '3341124421222441122444412234122423411222244412111222222222341111112222223344411441424111223412222222' +
  '2111244441141222243333344111111111122222222222233333444444444144111111111222222333444411112223111122' +
  '2234444444134411122222234111111222233422111222221111111233344122222223441124444422223323334234342223' +
  '4444441242222222223224222223334433344444413411141134134113344411111111321141111111334444444111334401' +
  '1112223444112234444444111111112333444411111234444111111112222222223333334444444444444444444444441333' +
  '4444441111111111122233333333444444444441311341111323443444144411111113444444441334444411341124444444' +
  '4414412223444444133111133331111334441222444441111122222233344441222222233344111122222344222211112222' +
  '3444444112222331224413111112222331222222233334122411122222334121234441221112222334410112341411122222' +
  '3333333441223334444111122222242233333334444444444444112222333411411113444411111112222223333333444444' +
  '4441111141111111111111111122222333444411222222244441111112222222233444444444411111111222333444444111' +
  '1411112334444441111222222223444444441111111144111142222234444111112211134444411111123444444444441112' +
  '2233441122341122224244444411110122222233441411122222222222333334444444444441111222222233334411122222' +
  '2233444112233341444444111111112222222222233333334444444444444444444444444441111111222233334111111222' +
  '2222233441111111333333334111122222223334444441122222222222222323333333444414444444444444441112222222' +
  '2222234444114444444422223344414412211134442344144112333334444442222231124111242234434441123441111133' +
  '3334444444111113344444444113344444412222334441111111113334444111111133441444111111111112222222333333' +
  '3444444444444444444111111334441111112334444411111112223333344444444444134113444111144411144413112122' +
  '2202211111113333344411111341344122233331334441123344444141421411122334342224144113433144214443122322' +
  '2321144314211412124224444122431414311143112443141422231222121122443431223311423221114122244211223332' +
  '114241242312441211144331334421322121111221221233134332122121311233212111114444111242111203041';

/**
 * High-frequency polyphones (多音字), tone-sandhi chars (一/不), and modal particles
 * excluded from strict `getCharTone` so the parser never assigns an ambiguous tone.
 */
const POLYPHONE_STR =
  '一不啊吧吗呢嘛么们啦哇呀呐哦哟哎唉嗯罢咯呗长行乐重发还好看着的得地了和没落觉少数间中分切只传倒弹当都度假将教结空量露难宁散折转调应相似盛省识宿提鲜兴血燕咽要藏朝' +
  '正种处降更背差曾称乘冲创答单担待恶缝服干供骨观冠过哈号喝横华划晃会混几济纪夹角脚解禁尽劲卷卡埋蔓闷蒙秘模磨胖泡喷片漂撇泊铺奇悄亲曲圈丧扫色塞刹煞舍参率说汤通吐瓦' +
  '系吓纤削压叶佣与语晕载脏扎炸占涨挣钻作薄剥别便屏颤澄臭撮囤佛给龟荷哄稽校颈吭累溜笼抹脉靡哪粘拧弄辟翘什石氏属伺帖褪殷饮约爪召著琢艾熬拗扒把膀炮曝奔绷扁瘪伯卜禅场' +
  '车匙畜揣攒钉读坊脯杆葛勾估谷核豁缉嚼缴剿藉倔拉勒楞俩氓泥朴栖蹊茄任杉扇裳挑拓尾委蔚巷吁旋钥曳尉幢兹仔柞咳蛤槛厦轧咋埔为阙';

/** Packed `<char><tone>` overrides for `getCharToneRelaxed` on common lyric polyphones. */
const RELAXED_TONE_PACKED =
  '一1不4落4行2间1重2空1长2乐4发1还2好3为4看4着2得2地4和2没2觉2少3数4中1分1切1只3传2倒4弹2当1都1度4假3将1教1结2量4露4难2宁2' +
  '散4折2转3调4应1相1似4盛4省3识2宿4提2鲜1兴1血4燕4咽4要4藏2朝2正4种3处4降4更4背4差4曾2称1乘2冲1创4答2单1担1待4恶4缝4服2干1' +
  '供4骨3观1冠1过4哈1号4喝1横2华2划2晃4会4混4几3济4纪4夹1角3脚3解3禁4尽4劲4卷3卡3埋2蔓4闷4蒙2秘4模2磨2胖4泡4喷1片4漂1撇1泊2' +
  '铺1奇2悄1亲1曲3圈1丧4扫3色4塞4刹4煞4舍3参1率4说1汤1通1吐3瓦3系4吓4纤1削1压1叶4佣1与3语3晕1载4脏1扎1炸4占4涨3挣1钻1作4薄2' +
  '剥1别2便4屏2颤4澄2臭4撮1囤2佛2给3龟1荷2哄1稽1校4颈3吭1累4溜1笼2抹3脉4靡3哪3粘1拧2弄4辟4翘4什2石2氏4属3伺4帖3褪4殷1饮3约1' +
  '爪3召4著4琢2艾4熬2拗4扒1把3膀3炮4曝4奔1绷1扁3瘪3伯2禅2场3车1畜4揣1攒3钉1读2坊1脯3杆1葛2勾1估1谷3核2豁4缉1嚼2缴3剿3藉4倔2' +
  '拉1勒4楞4俩3氓2泥2朴3栖1蹊1茄2任4杉1扇4裳2挑1拓4尾3委3蔚4巷4吁4旋2钥4曳4尉4幢4兹1仔3柞4咳2蛤2槛3厦4轧4咋3埔3阙4阕4';

/** Packed `<char><left><right>` decompositions (300 entries). */
const SPLIT_LR_PACKED =
  '明日月剑佥刂破石皮斩车斤锋钅夆澜氵阑清氵青海氵每河氵可浪氵良潮氵朝泪氵目江氵工灯火丁燃火然炫火玄炽火只秋禾火林木木枫木风影景彡红纟工绯纟非织纟只绝纟色绘纟会' +
  '诗讠寺语讠吾歌哥欠咏口永唱口昌听口斤鸣口鸟惊忄京情忄青忆忄乙惜忄昔恨忄艮愧忄鬼弦弓玄张弓长弧弓瓜强弓虽时日寸映日央晴日青暗日音晓日尧暖日爰晚日免晖日军昭日召' +
  '曜日翟银钅艮镜钅竟钟钅中铁钅失错钅昔锦钅帛铭钅名好女子如女口妙女少妖女夭烟火因烁火乐灼火勺烧火尧绽纟定碎石卒碑石卑砂石少研石开砚石见纸纟氏残歹戋独犭虫狂犭王' +
  '狼犭良狐犭瓜神礻申祈礻斤禅礻单鹏朋鸟羽习习跃足夭踏足沓踪足宗辉光军耀光翟故古攵放方攵敌舌攵战占戈戏又戈双又又对又寸观又见欢又欠叹口又吹口欠吻口勿响口向唤口奂' +
  '呼口乎醒酉星醉酉卒酒氵酉浮氵孚渡氵度淡氵炎浓氵农漫氵曼漂氵票沧氵仓演氵寅冰冫水冷冫令冻冫东凝冫疑决冫夬净冫争凉冫京初衤刀袖衤由衫衤彡裙衤君袍衤包虹虫工蝶虫枼' +
  '蝉虫单相木目枝木支柳木卯桃木兆梅木每桂木圭樱木婴桥木乔楼木娄枯木古杯木不孤子瓜别另刂刻亥刂刹杀刂刚冈刂动云力倾亻顷停亻亭信亻言像亻象仙亻山侠亻夹伴亻半依亻衣' +
  '借亻昔传亻专休亻木怜忄令怅忄长悟忄吾悄忄肖悦忄兑悔忄每怀忄不慢忄曼懂忄董扫扌彐执扌丸折扌斤挽扌免挥扌军拂扌弗掠扌京指扌旨提扌是转车专轻车圣轮车仑轩车干城土成' +
  '境土竟域土或埋土里地土也魂云鬼魄白鬼魅鬼未新亲斤知矢口短矢豆秒禾少程禾呈稀禾希烛火虫煌火皇灿火山烂火兰熄火息烬火尽眼目艮眸目牟瞳目童瞬目舜眠目民眺目兆盼目分' +
  '睛目青路足各跳足兆阳阝日阴阝月阶阝介阵阝车陌阝百际阝祭院阝完隐阝急彩采彡雕周隹难又隹谁讠隹许讠午诉讠斥词讠司话讠舌谜讠迷谎讠荒调讠周诺讠若读讠卖谈讠炎说讠兑' +
  '记讠己韵音匀行彳亍律彳聿驰马也终纟冬纱纟少绮纟奇缘纟彖期其月朗良月胜月生胭月因胧月龙朋月月静青争现王见珠王朱璃王离琥王虎珀王白璀王崔璨王粲玲王令珑王龙环王不' +
  '瑰王鬼珊王册瑚王胡峰山夆岭山令吟口今啸口肃辞舌辛甜舌甘救求攵数娄攵敬苟攵泼氵发铃钅令铮钅争锐钅兑铸钅寿销钅肖凄冫妻凛冫禀冽冫列凋冫周松木公栖木西梧木吾桐木同' +
  '曦日羲曙日署汐氵夕汀氵丁源氵原浅氵戋沙氵少波氵皮泊氵白涌氵勇消氵肖涯氵厓泣氵立润氵闰';

/** Packed `<char><top><bottom>` decompositions (170 entries). */
const SPLIT_TB_PACKED =
  '音立日意音心霜雨相霄雨肖霓雨儿雪雨彐云二厶雾雨务雷雨田露雨路零雨令霁雨齐霖雨林霏雨非墨黑土尘小土尖小大坠队土壁辟土落艹洛花艹化草艹早苍艹仓蓝艹监茫艹芒萤艹虫' +
  '莲艹连若艹右芳艹方英艹央茗艹名蓉艹容荷艹何菲艹非萌艹明萧艹肃梦林夕星日生晨日辰暮莫日景日京晕日军昌日日炎火火焚林火灾宀火灵彐火焦隹灬烈列灬照昭灬点占灬思田心' +
  '念今心忘亡心恋亦心悲非心愁秋心愿原心想相心感咸心惑或心怒奴心怨夗心忍刃心息自心悠攸心志士心忠中心恩因心空穴工穹穴弓窗穴囱穿穴牙笔⺮毛笺⺮戋笑⺮夭笛⺮由筝⺮争' +
  '笙⺮生箫⺮肃符⺮付篇⺮扁章立早竟立儿童立里裂列衣袭龙衣装壮衣裳尚衣岚山风岩山石岳丘山崩山朋岁山夕字宀子安宀女宁宀丁宇宀于宙宀由守宀寸寂宀叔寞宀莫宿宀佰宫宀吕' +
  '家宀豕室宀至客宀各容宀谷寄宀奇定宀疋实宀头宝宀玉宣宀亘宵宀肖泉白水柔矛木案安木杳木日杏木口梨利木誓折言誉兴言警敬言古十口否不口吾五口名夕口多夕夕界田介奇大可' +
  '奈大示夺大寸奔大卉分八刀剪前刀劈辟刀背北月肯止月肖小月紫此糸繁敏糸累田糸絮如糸帛白巾帘穴巾常尚巾幕莫巾盖羊皿盛成皿盟明皿尽尺冫冬夂冫召刀口含今口全人王会人云' +
  '赏尚贝显日业晃日光暂斩日早日十昏氏日智知日最日取旦日一写冖与灭一火鸾亦鸟鹭路鸟鸢弋鸟';

/** Packed `<char><p1><p2><p3>` decompositions (28 entries). */
const SPLIT_TRI_PACKED =
  '森木木木晶日日日焱火火火淼水水水鑫金金金众人人人品口口口磊石石石轰车又又犇牛牛牛矗直直直碧王白石望亡月王密宀必山冥冖日六琴王王今瑟王王必染氵九木辩辛讠辛辨辛刂辛' +
  '树木又寸街彳圭亍衍彳氵亍斑王文王谢讠身寸粥弓米弓鸿氵工鸟湖氵古月';

const SEMANTIC_PACKED: ReadonlyArray<readonly [SemanticTag, string]> = [
  ['wind', '风岚飘吹拂飒飙卷摇飞扬霄飓飕翔翩袅'],
  ['water', '水雨泪海河流浪潮澜滴雾露雪霜冰凌泉漫渡沧溪湖潭渊汐漪涟江波涛冽冻凝霖霏霁'],
  ['mirror', '镜映影倒幻虚双瞳眸照琉璃梦胧朦魅'],
  ['fall', '坠落跌沉降陨凋零残下倾殒'],
  ['fire', '火燃焰焚灼炽烁炫煌爆绽赤霞明耀光阳烬烛灯炎烽曦晖晨晓星灿烂烈'],
  ['blade', '刃斩剑裂破锋刺劈碎断折杀枪戈刀削割戮戟箭刻刹'],
];

const FEIHUA_PACKED: Record<FeihuaTheme, string> = {
  风: '风岚飘吹拂飒飙飓飕卷摇飞扬霄云天轻散掠舞凌翔翩气声遥空烟尘',
  月: '月明朗望朝期阴晴圆缺弯弦宵夜星光影寒银清辉映照孤残冷秋霜梦',
  刃: '刃刀剑斩裂破锋刺劈碎断折杀枪戈削割刻刹刚烈铁银寒芒血战敌',
  墨: '墨笔纸砚书字画诗歌词韵章句笺印卷黑丹青素毫泼染写描绘落提收点痕',
  光: '光明耀照映辉曜曦晖晨晓晴日星火灯烛焰燃炫烁炽灿烂煌霞霓虹阳白金',
  夜: '夜宵暮晚昏暗黑眠梦醒星月灯烛影寂寞静寒深沉独孤露萤幕雾残',
  花: '花草落芳芬英芽莲荷梅兰竹菊桃柳樱枫枝叶绽开凋零春红绯紫香蝶萤',
  水: '水雨泪海河流浪潮澜江溪湖池泉滴雾露淋涌渡漫沧波涛清浅深浮沉冰',
  霜: '霜雪冰冷寒冻凌冽凛凝凉冬白银露雾秋凋零残孤清寂风月夜碎',
  心: '心思念忘恋悲愁愿想感惑怒怨忍息悠情惊忆惜恨愧怜怅悟悄悦悔怀怕梦魂',
};

const CORRUPT_MAP: Record<string, string> = {
  鸿: '洪', 墨: '黑', 刃: '刀', 斩: '暂', 明: '朋', 风: '凤',
  夜: '液', 落: '洛', 光: '晃', 星: '腥', 梦: '婪', 影: '景',
  笔: '笨', 纸: '抵', 声: '生', 清: '晴', 音: '暗', 行: '衍',
  字: '守', 间: '问', 印: '卯', 河: '何', 流: '硫', 霜: '厢',
  寒: '塞', 空: '穿', 破: '坡', 晓: '浇', 霓: '睨', 虹: '红',
  裂: '烈', 锋: '峰', 扫: '归', 燃: '然', 焚: '禁', 电: '甩',
  耀: '跃', 绽: '定', 花: '化', 草: '早', 潮: '嘲', 澜: '栏',
  韵: '均', 律: '建', 歌: '哥', 残: '浅', 终: '冬', 章: '草',
  惊: '凉', 宵: '霄', 驰: '池', 程: '称', 点: '占', 笺: '浅',
  提: '堤', 掠: '凉', 演: '寅', 穿: '窃', 初: '补', 素: '索',
  剑: '敛', 镜: '境', 尘: '尖', 魂: '魄', 魄: '魅', 弦: '玄',
  月: '目', 日: '曰', 天: '夭', 云: '去', 雨: '两', 雪: '雷',
  雾: '务', 露: '路', 火: '灭', 焰: '陷', 灰: '灭', 灯: '钉',
  海: '晦', 浪: '狼', 泪: '目', 冰: '水', 冷: '怜', 凝: '疑',
  心: '必', 情: '晴', 思: '恩', 念: '含', 忘: '妄', 悲: '非',
  愁: '秋', 愿: '原', 碎: '醉', 断: '继', 折: '拆', 杀: '刹',
  诗: '寺', 语: '悟', 词: '伺', 话: '活', 谜: '迷', 诺: '若',
  飞: '乙', 舞: '无', 醉: '碎', 醒: '星', 孤: '狐', 独: '浊',
  静: '净', 暗: '音', 晴: '睛', 暖: '缓', 晚: '挽', 归: '扫',
  来: '未', 去: '云', 生: '尘', 死: '歹', 真: '直', 假: '暇',
  虚: '虎', 幻: '幼', 世: '廿', 界: '介', 时: '寸', 秋: '愁',
  年: '午', 岁: '夕', 春: '蠢', 夏: '复', 冬: '尽', 蓝: '篮',
  白: '百', 红: '江', 绯: '非', 紫: '此', 青: '清', 苍: '仓',
  金: '全', 银: '很', 玉: '王', 珠: '朱', 琴: '瑟', 瑟: '琴',
  笛: '苗', 筝: '争', 箫: '肃', 钟: '中', 鼓: '故', 城: '诚',
  楼: '缕', 桥: '乔', 门: '闪', 窗: '空', 路: '露', 舟: '丹',
};

const CORRUPT_FALLBACK = ['█', '▓', '▒', '※', '错', '伪', '虚', '乱', '断', '裂'] as const;

let toneMap: Map<string, ToneNumber> | null = null;
let initialMap: Map<string, string> | null = null;
let polyphoneSet: Set<string> | null = null;
let relaxedToneMap: Map<string, ToneNumber> | null = null;
let splitMap: Map<string, CharSplit> | null = null;
let semanticMap: Map<string, SemanticTag> | null = null;
let feihuaSets: Map<string, Set<string>> | null = null;

function ensureToneIndex(): void {
  if (toneMap !== null) return;
  toneMap = new Map<string, ToneNumber>();
  initialMap = new Map<string, string>();
  const len = CHAR_KEYS.length;
  for (let i = 0; i < len; i++) {
    const ch = CHAR_KEYS[i]!;
    initialMap.set(ch, CHAR_INITIALS[i]!);
    const t = CHAR_TONES.charCodeAt(i) - 48;
    if (t >= 1 && t <= 4) {
      toneMap.set(ch, t as ToneNumber);
    }
  }
}

function ensurePolyphoneSet(): Set<string> {
  if (polyphoneSet === null) {
    polyphoneSet = new Set<string>(Array.from(POLYPHONE_STR));
  }
  return polyphoneSet;
}

function ensureRelaxedToneMap(): Map<string, ToneNumber> {
  if (relaxedToneMap === null) {
    relaxedToneMap = new Map<string, ToneNumber>();
    for (let i = 0; i < RELAXED_TONE_PACKED.length; i += 2) {
      const ch = RELAXED_TONE_PACKED[i]!;
      const t = RELAXED_TONE_PACKED.charCodeAt(i + 1) - 48;
      if (t >= 1 && t <= 4) {
        relaxedToneMap.set(ch, t as ToneNumber);
      }
    }
  }
  return relaxedToneMap;
}

function ensureSplitMap(): Map<string, CharSplit> {
  if (splitMap === null) {
    splitMap = new Map<string, CharSplit>();
    for (let i = 0; i < SPLIT_LR_PACKED.length; i += 3) {
      splitMap.set(SPLIT_LR_PACKED[i]!, {
        structure: 'lr',
        parts: [SPLIT_LR_PACKED[i + 1]!, SPLIT_LR_PACKED[i + 2]!],
      });
    }
    for (let i = 0; i < SPLIT_TB_PACKED.length; i += 3) {
      splitMap.set(SPLIT_TB_PACKED[i]!, {
        structure: 'tb',
        parts: [SPLIT_TB_PACKED[i + 1]!, SPLIT_TB_PACKED[i + 2]!],
      });
    }
    for (let i = 0; i < SPLIT_TRI_PACKED.length; i += 4) {
      splitMap.set(SPLIT_TRI_PACKED[i]!, {
        structure: 'tri',
        parts: [SPLIT_TRI_PACKED[i + 1]!, SPLIT_TRI_PACKED[i + 2]!, SPLIT_TRI_PACKED[i + 3]!],
      });
    }
  }
  return splitMap;
}

function ensureSemanticMap(): Map<string, SemanticTag> {
  if (semanticMap === null) {
    semanticMap = new Map<string, SemanticTag>();
    for (const [tag, chars] of SEMANTIC_PACKED) {
      for (const ch of chars) {
        semanticMap.set(ch, tag);
      }
    }
  }
  return semanticMap;
}

function ensureFeihuaSets(): Map<string, Set<string>> {
  if (feihuaSets === null) {
    feihuaSets = new Map<string, Set<string>>();
    for (const theme of FEIHUA_THEMES) {
      feihuaSets.set(theme, new Set<string>(Array.from(FEIHUA_PACKED[theme])));
    }
  }
  return feihuaSets;
}

function firstChar(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const cp = trimmed.codePointAt(0);
  return cp === undefined ? '' : String.fromCodePoint(cp);
}

/** Returns true if `ch` is in the high-frequency polyphone / sandhi exclusion set. */
export function isPolyphone(ch: string): boolean {
  const c = firstChar(ch);
  return c !== '' && ensurePolyphoneSet().has(c);
}

/**
 * Strict Mandarin tone lookup (`1 | 2 | 3 | 4`).
 * Returns `null` for polyphones (多音字), tone-sandhi chars (一/不), neutral-tone
 * particles, and unknown characters so charts never assign a misleading tone.
 */
export function getCharTone(ch: string): ToneNumber | null {
  const c = firstChar(ch);
  if (!c || ensurePolyphoneSet().has(c)) return null;
  ensureToneIndex();
  return toneMap!.get(c) ?? null;
}

/**
 * Relaxed Mandarin tone lookup that also returns the primary lyric-friendly tone
 * for common polyphones (e.g. 落→4, 行→2, 间→1, 重→2, 空→1).
 * Still returns `null` for neutral-tone particles (的/了/啊/呢/吗/吧) and unknown chars.
 */
export function getCharToneRelaxed(ch: string): ToneNumber | null {
  const c = firstChar(ch);
  if (!c) return null;
  const override = ensureRelaxedToneMap().get(c);
  if (override !== undefined) return override;
  ensureToneIndex();
  return toneMap!.get(c) ?? null;
}

/**
 * Returns the lowercase pinyin initial (`'a'..'z'`) for a Chinese character,
 * or the first ASCII letter lowercased for Latin words. Returns `null` otherwise.
 */
export function getPinyinInitial(ch: string): string | null {
  const trimmed = ch.trim();
  if (!trimmed) return null;
  const c = firstChar(trimmed);
  if (c.length === 1) {
    const code = c.charCodeAt(0);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      return c.toLowerCase();
    }
  }
  ensureToneIndex();
  const found = initialMap!.get(c);
  if (found !== undefined) return found;
  const latinMatch = /[A-Za-z]/.exec(trimmed);
  return latinMatch ? latinMatch[0].toLowerCase() : null;
}

/**
 * Returns a curated structural decomposition for `ch`, or `null` if not in table.
 * Returns a fresh copy of `parts` so callers cannot mutate shared dictionary state.
 */
export function splitChar(ch: string): CharSplit | null {
  const c = firstChar(ch);
  if (!c) return null;
  const entry = ensureSplitMap().get(c);
  if (!entry) return null;
  return { structure: entry.structure, parts: entry.parts.slice() };
}

/** Returns the number of curated entries in the structural decomposition table. */
export const SPLIT_CHAR_COUNT = 498;

/** Returns the poetic visual/FX semantic tag for `ch`, or `null` if untagged. */
export function getSemanticTag(ch: string): SemanticTag | null {
  const c = firstChar(ch);
  if (!c) return null;
  return ensureSemanticMap().get(c) ?? null;
}

/**
 * Checks whether a lyric character/token matches the active Feihualing (飞花令) theme.
 * Matches the theme character itself as well as its curated thematic/radical set.
 */
export function matchesFeihualing(ch: string, themeChar: string): boolean {
  const theme = firstChar(themeChar);
  const trimmed = ch.trim();
  if (!theme || !trimmed) return false;
  const set = ensureFeihuaSets().get(theme);
  for (const unit of trimmed) {
    if (unit === theme) return true;
    if (set !== undefined && set.has(unit)) return true;
  }
  return false;
}

/** Returns the deterministic daily Feihualing theme character for the given local date. */
export function getDailyFeihuaChar(date: Date = new Date()): FeihuaTheme {
  const dayIndex = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000,
  );
  const len = FEIHUA_THEMES.length;
  return FEIHUA_THEMES[((dayIndex % len) + len) % len]!;
}

/**
 * Returns a visually/phonetically similar or deterministic glitch substitute
 * glyph for `corrupt` (勘误字) notes. Never returns the input glyph itself.
 */
export function getCorruptGlyph(ch: string): string {
  const c = firstChar(ch);
  if (!c) return CORRUPT_FALLBACK[0];
  const mapped = CORRUPT_MAP[c];
  if (mapped !== undefined && mapped !== c) return mapped;
  let hash = 2166136261;
  for (let i = 0; i < c.length; i++) {
    hash ^= c.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % CORRUPT_FALLBACK.length;
  const pick = CORRUPT_FALLBACK[idx]!;
  return pick === c ? CORRUPT_FALLBACK[(idx + 1) % CORRUPT_FALLBACK.length]! : pick;
}
