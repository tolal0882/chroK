import type { Copy } from './en';

export const km: Copy = {
  lSim:'ចុះបើភ្លៀងធ្លាក់?', // TODO: team check
  simTitle:'ចុះបើភ្លៀងធ្លាក់?', // TODO: team check
  simNow:(mm: number,time: string)=>`ក្លែងធ្វើ៖ ${mm} មម, ក្រោយ ${time}`, // TODO: team check
  simStorm:'ភ្លៀងក្នុង ២ ម៉ោង', // TODO: team check
  simMm:(mm: number)=>`${mm} មម`, // TODO: team check
  simSlider:'រយៈពេលចាប់តាំងពីភ្លៀងចាប់ផ្តើម', // TODO: team check
  simTime:(min: number)=>`${Math.floor(min/60)} ម៉ោង${min%60?` ${min%60} នាទី`:''}`, // TODO: team check
  simPlay:'ចាក់', // TODO: team check
  simPause:'ផ្អាក', // TODO: team check
  simFailed:'មិនអាចផ្ទុកការក្លែងធ្វើបានទេ', // TODO: team check
  simNote:'នេះជាគំរូកុំព្យូទ័រ មិនមែនផ្ទាល់ និងមិនមែនជាការព្យាករណ៍ទេ។ ប៊ូតុងបង្ហាញភ្លៀងក្នុង ២ ម៉ោង។ គ្មានពណ៌ មិនមែនមានន័យថាស្ងួតទេ។ ការរកផ្លូវមិនប្រើវាទេ។', // TODO: team check
  dataSim:'ចុះបើភ្លៀងធ្លាក់? ការក្លែងធ្វើទឹកលិចនេះជាគំរូលំហូរទឹកលើក្រឡា ៣០ ម៉ែត្រ ធ្វើដោយ Chrok ខែធ្នូ ២០២៦។ កម្ពស់ដីត្រូវបានកែ ដើម្បីឱ្យភ្លៀង ៦០ មីលីម៉ែត្រក្នុង ២ ម៉ោង ខិតជិតជម្រៅដែលមានគេរាយការណ៍។ វាត្រូវនឹងផ្លូវ ១៤ ក្នុងចំណោម ១៦ ដែលដឹងជម្រៅ។', // TODO: team check
  dataSimLimits:'បើគ្មានការស្ទង់មតិទេ គំរូនេះរកផ្លូវលិចទឹកមិនប្រសើរជាងការបោះកាក់ទេ ដូច្នេះកុំទុកចិត្តវាសម្រាប់ផ្លូវនីមួយៗ។ ទំហំលូ និងភ្លៀង គឺជាការសន្មតរបស់យើង។ សាលារាជធានីបានរាយការណ៍ភ្លៀង ១០៥ មីលីម៉ែត្រក្នុង ២ ម៉ោង នៅថ្ងៃទី ៦ ខែសីហា ២០២០។', // TODO: team check
  dataSimSources:'ដី៖ Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved។ គម្របដី៖ ESA WorldCover 2021, CC BY 4.0។ ទឹក និងផ្លូវ៖ អ្នករួមចំណែក OpenStreetMap, ODbL។', // TODO: team check
  lReported:'ផ្លូវលិចទឹកដែលមានគេរាយការណ៍', // TODO: team check
  reportsFailed:'មិនអាចផ្ទុករបាយការណ៍ទឹកលិចបានទេ', // TODO: team check
  reportsLoading:'កំពុងផ្ទុករបាយការណ៍ទឹកលិច…', // TODO: team check
  layerFailed:'មិនអាចផ្ទុកបានទេ', // TODO: team check
  lDistricts:'ខណ្ឌ', // TODO: team check
  lLostWater:'បឹង និងដីសើមដែលបាត់បង់ ១៩៨៤ ដល់ ២០២០', // TODO: team check
  lostWaterCard:'ពីមុនមានទឹកនៅទីនេះ។ នេះមិនមែនជាការព្រមានទឹកជំនន់ទេ។ ប្រភព៖ Open Development Cambodia, JRC។', // TODO: team check
  dataTitle:'អំពីទិន្នន័យរបស់យើង', // TODO: team check
  dataSub:'ប្រភព ឆ្នាំ និងអាជ្ញាបណ្ណ', // TODO: team check
  dataMap:'នៅលើផែនទី', // TODO: team check
  dataLive:'ផ្ទាល់', // TODO: team check
  dataFacts:'ព័ត៌មានពិត', // TODO: team check
  dataReports:'ផ្លូវលិចទឹកដែលមានគេរាយការណ៍៖ ការស្ទង់មតិ Chrok ខែធ្នូ ២០២៦ និងព័ត៌មានពីឆ្នាំ ២០២៣ ដល់ ២០២៦។ កាតផ្លូវនីមួយៗបង្ហាញប្រភព។ មិនទាន់មានអាជ្ញាបណ្ណទេ។', // TODO: team check
  dataStreets:'ខ្សែផ្លូវ ផែនទី និងទីកន្លែង៖ អ្នករួមចំណែក OpenStreetMap, ODbL។ ផែនទី៖ OpenFreeMap។', // TODO: team check
  dataDistricts:'ព្រំប្រទល់ខណ្ឌ៖ Open Development Cambodia តាមរយៈ geoBoundaries, ២០១៤, CC BY 4.0', // TODO: team check
  dataOldBorders:'ព្រំប្រទល់ទាំងនេះចាស់ជាងការកែប្រែឆ្នាំ ២០១៩ ដូច្នេះគ្មានបឹងកេងកង និងកំបូលទេ។', // TODO: team check
  dataLost:'បឹង និងដីសើមដែលបាត់បង់៖ JRC Global Surface Water, ១៩៨៤ ដល់ ២០២០ ផ្សាយដោយ Open Development Cambodia។ ប្រើបានដោយត្រូវបញ្ជាក់ប្រភព។', // TODO: team check
  dataRain:'ភ្លៀងឥឡូវ និងការព្យាករណ៍ភ្លៀង៖ Open-Meteo, CC BY 4.0។', // TODO: team check
  dataHarm:'ទឹកជំនន់ប៉ះពាល់ដោយផ្ទាល់ ៣២៤,៤៤៤ នាក់នៅភ្នំពេញ ពីឆ្នាំ ១៩៩៦ ដល់ ២០២១ (Open Development Cambodia, NCDM)។', // TODO: team check
  dataHarmNote:'ចំនួននេះរាប់ទាំងទឹកជំនន់ទន្លេ ហើយមនុស្សម្នាក់អាចត្រូវបានរាប់ច្រើនដង។ អាជ្ញាបណ្ណ៖ CC BY-SA។', // TODO: team check
  dataJica:'JICA បានរាប់ផ្លូវលិចទឹក ១,៦៩២ ក្នុង ២៧ តំបន់ នៅក្នុង និងជុំវិញភ្នំពេញ។', // TODO: team check
  dataJicaNote:'ចំនួននេះមកពីមុនពេលលូថ្មីសាងសង់រួចនៅឆ្នាំ ២០២១។', // TODO: team check
  dataOpen:'បើកប្រភព', // TODO: team check
  nearTitle:(street: string,depth: string,when: string)=>`មានគេរាយការណ៍ទឹកលិចនៅជិតអ្នក៖ ${street}, ${depth}, ${when}`, // TODO: team check
  nearMore:(count: number)=>`មាន ${count} កន្លែងទៀតក្នុងចម្ងាយ ៥០០ ម៉ែត្រ។`, // TODO: team check
  nearNone:'គ្មានរបាយការណ៍ទឹកលិចនៅជិតអ្នកទេ', // TODO: team check
  nearNoGps:'សូមបើកទីតាំង ដើម្បីមើលរបាយការណ៍ទឹកលិចនៅជិតអ្នក។', // TODO: team check
  notDry:'នេះមិនមែនមានន័យថាផ្លូវស្ងួតទេ', // TODO: team check
  routeAvoids:(streets: string)=>`ចៀសវាង ${streets}`, // TODO: team check
  nearRouteReport:(report: string)=>`នៅជិតផ្លូវនេះ · ${report}`,
  routeNoReports:'គ្មានផ្លូវដែលមានគេរាយការណ៍នៅតាមផ្លូវនេះទេ', // TODO: team check
  routeCrosses:(street: string,depth: string,distance: string)=>`កាត់តាម ${street}, គេរាយការណ៍ថា ${depth}, ${distance}`, // TODO: team check
  legendTitle:'ជម្រៅទឹកដែលមានគេរាយការណ៍', // TODO: team check
  legendNote:'ផ្លូវដែលគ្មានខ្សែពណ៌ គឺគ្មានរបាយការណ៍ទេ។ នេះមិនមែនមានន័យថាផ្លូវស្ងួតទេ។', // TODO: team check
  depthWord:{ankle:'កជើង',hub:'ស្នូលកង់',exhaust:'បំពង់ផ្សែង',knee:'ជង្គង់',unknown:'មិនដឹងជម្រៅ'}, // TODO: team check
  reportedWhen:'ពេលណា', // TODO: team check
  reportedSource:'ប្រភព', // TODO: team check
  alsoReported:'រាយការណ៍ដោយ', // TODO: team check
  notChecked:'មិនទាន់បានពិនិត្យ', // TODO: team check
  exactPart:'មិនដឹងកន្លែងលិចទឹកពិតប្រាកដទេ។', // TODO: team check
  reportedFloods:'កន្លែងលិចដែលមានគេរាយការណ៍', // TODO: team check
  closeCard:'បិទ', // TODO: team check
  rainLive:(mm: number)=>`ភ្លៀងឥឡូវ៖ ${mm.toFixed(1)} មីលីម៉ែត្រក្នុងមួយម៉ោង (Open-Meteo)`, // TODO: team check
  rainLoading:'កំពុងពិនិត្យភ្លៀង…', // TODO: team check
  rainTitle:'ការព្យាករណ៍ភ្លៀង', // TODO: team check
  rainFcSteps:['ឥឡូវ','+១ ម៉ោង','+២ ម៉ោង','+៣ ម៉ោង'], // TODO: team check
  rainFcStep:(mm: string,from: string,to: string)=>`${mm} មីលីម៉ែត្រ ពីម៉ោង ${from} ដល់ ${to}`, // TODO: team check
  rainFcLoading:'កំពុងផ្ទុកការព្យាករណ៍ភ្លៀង…', // TODO: team check
  rainFcFailed:'មិនអាចផ្ទុកការព្យាករណ៍ភ្លៀងបានទេ', // TODO: team check
  rainFcNote:'ភ្លៀងសម្រាប់ទីក្រុងទាំងមូល។ វាអាចខកខានព្យុះតូចៗក្នុងតំបន់។ វាមិនបង្ហាញថាផ្លូវណាលិចទឹកទេ។', // TODO: team check
  rainNone:'មិនមានទិន្នន័យភ្លៀងផ្ទាល់ទេ។', // TODO: team check
  calculating:'កំពុងស្វែងរកផ្លូវ…', // TODO: team check
  lvFail:'មិនអាចផ្ទុកផ្លូវនេះបានទេ។ យើងមិនដឹងពីស្ថានភាពផ្លូវទេ។', // TODO: team check
  search:'ស្វែងរកក្នុងភ្នំពេញ',whereTo:'ទៅទីណា?',chooseDestination:'ជ្រើសរើសគោលដៅ',chips:['ទីជម្រក','សាំង','ផ្សារ','ទឹកលិច'],
  now:'ឥឡូវ',shelters:'ទីជម្រកមានដំបូលជិតៗ',
  dir:'ទិសដៅ',start:'ចាប់ផ្តើម',save:'រក្សាទុក',saved:'បានរក្សាទុក',share:'ចែករំលែក',copied:'បានចម្លងឈ្មោះ',
  exampleStart:'ចំណុចចាប់ផ្ដើមគំរូ៖ ទួលគោក', // TODO: team check
  yourLoc:'ទីតាំងរបស់អ្នក',
  min:'នាទី',recents:'ថ្មីៗ',results:'លទ្ធផល',none:'រកមិនឃើញ',
  layers:'ស្រទាប់ផែនទី',lPlaces:'ចំណុចសម្គាល់',lShelters:'ទីជម្រក',l3d:'អគារ 3D',recenter:'ត្រឡប់មកកណ្តាល',north:'តម្រង់ជើងមេឃ និងផ្អៀង 3D',exit:'ចេញ',arr:'ដល់',then:'បន្ទាប់',collapse:'បិទផ្ទាំង',expand:'បើកផ្ទាំង',
  themeToLight:'ប្តូរទៅរបៀបភ្លឺ',themeToDark:'ប្តូរទៅរបៀបងងឹត',themeSystem:'ប្រព័ន្ធ',themeDay:'ថ្ងៃ',themeNight:'យប់',mapTheme:'ពណ៌ផែនទី',mapStyle:'រចនាប័ទ្មផែនទី',styleMonsoon:'Monsoon',styleOsm:'OSM',styleOsmFull:'OpenStreetMap',liquidGlass:'កញ្ចក់រលោង (Liquid glass)',glassOn:'បើក',glassOff:'បិទ',back:'ត្រឡប់ក្រោយ',menu:'ម៉ឺនុយ',language:'ភាសា',swap:'ប្តូរទីតាំង',
  gpsUnsupported:'កម្មវិធីរុករកនេះមិនគាំទ្រ GPS ទេ។',gpsOutside:'ទីតាំង GPS នៅក្រៅកម្ពុជា · បង្ហាញភ្នំពេញ',gpsDenied:'ទីតាំងត្រូវបានបិទ — សូមអនុញ្ញាតក្នុងការកំណត់ រួចចុចកំណត់ទីតាំង។',gpsRetry:'មិនអាចចាប់ GPS បានឥឡូវនេះ — ចុចកំណត់ទីតាំងម្តងទៀត។',offRoute:'ចេញពីផ្លូវ · កំពុងគណនាផ្លូវថ្មី…',
  turns:{straight:'បន្តទៅត្រង់',left:'បត់ឆ្វេង',right:'បត់ស្តាំ',slleft:'រក្សាខាងឆ្វេងបន្តិច',slright:'រក្សាខាងស្តាំបន្តិច',uturn:'បត់ត្រឡប់ក្រោយ'},turnArrive:'ដល់',
  open:'បើក ២៤ម៉ោង',type:{M:'ផ្សារទំនើប, ចំណតមានដំបូល',P:'ស្ថានីយ៍ប្រេង',K:'ផ្សារ, មានដំបូល',p:'ទីកន្លែង'},
  arrived:'អ្នកបានមកដល់',modes:['ម៉ូតូ','ឡាន','តុកតុក','ដើរ'],away:'ពីអ្នក',home:'ផ្ទះ · ទួលគោក',
  steps:['ទៅខាងជើងតាមផ្លូវ ២៨៩','បត់ស្តាំចូលមហាវិថីសហព័ន្ធរុស្ស៊ី','ទៅឆ្វេងហួសផ្សារធំថ្មី','បត់ស្តាំចូលមហាវិថីនរោត្តម','ដល់'],m:'ម',km:'គម',
  mapUnavailable:'ផែនទីមិនអាចប្រើបាន',profile:'ប្រវត្តិរូប',demoSession:'វគ្គសាកល្បង',demoAccess:'ការចូលប្រើសាកល្បង',login:'ចូលគណនី',signedIn:'បានចូលគណនី',accountSession:'គណនីកំពុងដំណើរការ',logout:'ចាកចេញ',
  clearSearch:'សម្អាតការស្វែងរក',vehicle:'យានជំនិះ',
  routePlov:'ផ្លូវច្រក',routeShortest:'ខ្លីបំផុត',routeOther:'ផ្លូវផ្សេង',
  routeMeta:(distance: string,time: string)=>`${distance}, មកដល់ម៉ោង ${time}`,startPlov:'ចាប់ផ្តើមផ្លូវច្រក',startShortest:'ចាប់ផ្តើមផ្លូវខ្លីបំផុត',startOther:'ចាប់ផ្តើមផ្លូវផ្សេង',from:'ពី',to:'ទៅ',
  end:'បញ្ចប់',
  notLoggedIn:'មិនទាន់ចូលគណនី',theme:'រូបរាង',
  goHome:'ទៅផ្ទះ',
  yourPlaces:'ទីកន្លែងរបស់អ្នក',placeHome:'ផ្ទះ',placeWork:'កន្លែងធ្វើការ',addHome:'បន្ថែមផ្ទះ',addWork:'បន្ថែមកន្លែងធ្វើការ',chooseHome:'ជ្រើសរើសផ្ទះរបស់អ្នក',chooseWork:'ជ្រើសរើសកន្លែងធ្វើការ',homeSaved:'បានរក្សាទុកផ្ទះ',workSaved:'បានរក្សាទុកកន្លែងធ្វើការ',am:'ព្រឹក',pm:'ល្ងាច',
  leaveNowAt:(time: string)=>`ចេញឥឡូវ ម៉ោង ${time}`,
  backToMap:'ត្រឡប់ទៅផែនទី',placeChange:'ប្តូរ',
  savedPlaces:'កន្លែងដែលបានរក្សាទុក',allCategories:'ទាំងអស់',loadingPlaces:'កំពុងផ្ទុកទីកន្លែងនៅក្បែរ…',
  tryAgain:'ព្យាយាមម្តងទៀត',
  setTitle:'ការកំណត់',setPrefs:'ចំណូលចិត្ត',setApp:'កម្មវិធី',setAlerts:'ការជូនដំណឹង',setHelp:'ជំនួយ',setAccount:'គណនី',
  accountConnected:'បានភ្ជាប់',accountManage:(name: string)=>`គ្រប់គ្រង ${name}`,accountDisconnect:(name: string)=>`ផ្ដាច់ ${name}`,
  accountDisconnected:(name: string)=>`បានផ្ដាច់ ${name}។`,accountKeepMethod:'សូមភ្ជាប់វិធីចូលគណនីមួយទៀត មុនពេលផ្ដាច់វិធីនេះ។',
  accountRecentSignIn:'សូមចូលគណនីម្ដងទៀត មុនពេលផ្លាស់ប្ដូរគណនីដែលបានភ្ជាប់។',accountUpdateFailed:'មិនអាចកែប្រែការភ្ជាប់នេះបានទេ។ សូមព្យាយាមម្ដងទៀត។',
  accountLoad:'ផ្ទុកគណនីដែលបានភ្ជាប់ឡើងវិញ',accountUpdating:'កំពុងដំណើរការ…',cancelAction:'បោះបង់',
  logoutTitle:'ចាកចេញពី Chrok?',logoutDescription:'អ្នកនឹងត្រឡប់ទៅផែនទីក្នុងនាមជាភ្ញៀវ។',logoutFailed:'មិនអាចចាកចេញបានទេ។ សូមព្យាយាមម្ដងទៀត។',
  setTelegram:'ដំណឹងតាម Telegram',setTelegramConnected:'បានភ្ជាប់ Telegram',setTelegramSetup:'ភ្ជាប់ Telegram ដើម្បីទទួលសារសាកល្បង។',
  setAlertPlaces:(labels: string)=>`ទីតាំងដែលបានរក្សាទុកសម្រាប់ដំណឹង · ${labels}`,setAlertPlacesEmpty:'រក្សាទុកផ្ទះ ឬកន្លែងធ្វើការដើម្បីរៀបចំដំណឹងតាមទីតាំង។',
  setFloodAlertsUnavailable:'ដំណឹងទឹកជំនន់ដោយស្វ័យប្រវត្តិមិនទាន់មានទេ។',
  setTestAlert:'ផ្ញើដំណឹងសាកល្បង',setTestAlertSending:'កំពុងផ្ញើដំណឹងសាកល្បង…',setTestAlertSent:'បានផ្ញើដំណឹងសាកល្បង។ សូមមើលការជជែក Chrok ក្នុង Telegram។',
  setTestAlertFailed:'មិនអាចផ្ញើដំណឹងសាកល្បងបានទេ។ សូមសាកល្បងម្ដងទៀត។',setTestAlertRate:'សូមរង់ចាំ ៣០ វិនាទី មុនផ្ញើដំណឹងសាកល្បងម្ដងទៀត។',
  setTestAlertStartBot:'មិនអាចផ្ញើដំណឹងបានទេ។ សូមបើកបូត Chrok ក្នុង Telegram ចុច Start រួចសាកល្បងម្ដងទៀត។',
  placeLabels:'ទីតាំងដែលមានស្លាក',placeLabel:'ដាក់ស្លាកទីតាំង',placeLabelEdit:'កែស្លាក',placeLabelCustomType:'ប្រភេទទីតាំងផ្ទាល់ខ្លួន (មិនចាំបាច់)',placeLabelName:'ឈ្មោះស្លាក',placeLabelSave:'រក្សាទុកស្លាក',
  placeLabelRemove:'លុបស្លាក',placeReminder:'កំណត់ការរំលឹក',
  placeLabelType:'ប្រភេទទីតាំង',placeLabelError:'មិនអាចរក្សាទុកការកែប្រែនេះបានទេ។ សូមសាកម្ដងទៀត។',
  placeUniversity:'សាកលវិទ្យាល័យ',placeShop:'ហាង',placeOther:'ផ្សេងទៀត',
  botPickSelect:'ប្រើចំណុចនេះ',botPickHint:'ចុចលើទីតាំងក្នុងផែនទី បន្ទាប់មកជ្រើស ប្រើចំណុចនេះ។',
  botRoutePlaceError:'មិនអាចបើកទីតាំងដែលបានរក្សាទុកនេះទេ។ សូមជ្រើសរើសម្ដងទៀតក្នុងបូត Chrok។',
  botPickError:'មិនអាចផ្ញើចំណុចនេះបានទេ។ សូមបើកផែនទីម្ដងទៀតពីម៉ឺនុយបូត Chrok។',
  botPickDone:'បានរក្សាទុកចំណុចសម្រាប់ការរំលឹក។ សូមត្រឡប់ទៅបូត ដើម្បីជ្រើសរើសម៉ោងចេញ។',
  botPickReturn:'ត្រឡប់ទៅ Telegram',
  placeSchool:'សាលារៀន',addSchool:'បន្ថែមសាលារៀន',chooseSchool:'ជ្រើសរើសសាលារៀនរបស់អ្នក',schoolSaved:'បានរក្សាទុកសាលារៀន',
  setReminder:'រំលឹកម៉ោងចេញ',reminderSetup:'កំណត់ការរំលឹកតាម Telegram សម្រាប់គោលដៅណាមួយ។',
  reminderDestination:'គោលដៅ',reminderSearch:'ស្វែងរក ឬបញ្ចូលទីតាំង',reminderTime:'ម៉ោងចេញ (ម៉ោងកម្ពុជា)',
  reminderRepeat:'ធ្វើឡើងវិញ',reminderOnce:'ម្ដង',reminderDaily:'រាល់ថ្ងៃ',reminderWeekdays:'ថ្ងៃចន្ទដល់សុក្រ',
  reminderDate:'ថ្ងៃចេញដំណើរ (ស្រេចចិត្ត)',reminderLead:'ជូនដំណឹង',reminderAtDeparture:'នៅម៉ោងចេញ',
  reminderMinutes:(n: number)=>`មុន ${n} នាទី`,reminderAdd:'កំណត់ការរំលឹក',reminderSaved:'បានកំណត់ការរំលឹកម៉ោងចេញ។',
  reminderNone:'មិនទាន់មានការរំលឹកតាមកាលវិភាគទេ។',reminderCancelled:'បានលុបការរំលឹកម៉ោងចេញ។',
  reminderCancelName:(place: string)=>`លុបការរំលឹកសម្រាប់ ${place}`,
  reminderLoadError:'មិនអាចផ្ទុកការរំលឹកបានទេ។',reminderPast:'ជ្រើសរើសម៉ោងចេញនៅពេលអនាគត។',
  reminderDuplicate:'ការរំលឹកនេះបានកំណត់រួចហើយ។',reminderLimit:'សូមលុបការរំលឹកមួយ មុននឹងបន្ថែមលើសពី ២០។',
  reminderSaveError:'មិនអាចកែប្រែការរំលឹកបានទេ។ សូមសាកល្បងម្ដងទៀត។',
  reminderBotHelp:'ក្នុងបូត Chrok ប្រើ /remind ដើម្បីបន្ថែមការរំលឹក ឬ /reminders ដើម្បីមើលកាលវិភាគ។',
  setSaved:'កន្លែងដែលបានរក្សាទុក',setPlaces:(n: number)=>`${n} កន្លែង`,setRemove:'លុប',setStarred:'កន្លែងដាក់ផ្កាយ',setLink:(name: string)=>`ភ្ជាប់ ${name}`,
  tripSummary:'សង្ខេបដំណើរ',tripComplete:'ដំណើរបានបញ្ចប់',tripArrived:'អ្នកមកដល់ហើយ!',tripDone:'រួចរាល់',tripSimulate:'សាកល្បងមកដល់',tripEnd:'បញ្ចប់ការនាំផ្លូវ',
  repOpen:'រាយការណ៍ស្ថានភាពផ្លូវ',repTitle:'របាយការណ៍ផ្លូវ',repAsk:'តើអ្នកឃើញអ្វី?',repSafe:'រាយការណ៍តែពេលអ្នកឈប់នៅកន្លែងមានសុវត្ថិភាព។',
  repKinds:{water:['មានទឹកលើផ្លូវ','ឃើញទឹកលិច'],blocked:['ផ្លូវត្រូវបិទ','មិនអាចឆ្លងកាត់បាន'],receded:['ទឹកស្រកហើយ','គ្មានទឹកដក់'],dry:['ផ្លូវស្ងួត','គ្មានទឹកនៅទីនេះទេ']}, // TODO: team check
  repDepths:{ankle:'កជើង',hub:'ស្នូលកង់',exhaust:'បំពង់ផ្សែង',knee:'ជង្គង់'}, // TODO: team check
  repHowDeep:'ទឹកជ្រៅប៉ុណ្ណា?',repDepthFirst:'សូមជ្រើសរើសជម្រៅទឹក។',
  demoMode:'របៀបសាកល្បង', // TODO: team check
  demoModeSub:'របាយការណ៍អ្នកជិះក្លែងធ្វើ', // TODO: team check
  demoBanner:'សាកល្បង៖ របាយការណ៍ក្លែងធ្វើ មិនមែនការពិតទេ', // TODO: team check
  demoPrivacy:'សាកល្បង៖ គ្មានអ្វីត្រូវបានផ្ញើ ឬរក្សាទុកទេ។', // TODO: team check
  demoSentStatus:'របាយការណ៍ក្លែងធ្វើ', // TODO: team check
  demoSentTitle:'នេះជាការសាកល្បង', // TODO: team check
  demoSentBody:'គ្មានអ្វីត្រូវបានផ្ញើ ឬរក្សាទុកទេ។ សូមមើលសញ្ញា «ក្លែងធ្វើ» នៅលើផែនទី។', // TODO: team check
  demoNoMarker:'គ្មានអ្វីត្រូវបានផ្ញើ ឬរក្សាទុកទេ។ របាយការណ៍ផ្លូវស្ងួតមិនបង្ហាញសញ្ញាទេ។', // TODO: team check
  demoTag:'ក្លែងធ្វើ', // TODO: team check
  demoNote:'គ្មានអ្នកជិះពិតប្រាកដផ្ញើរបាយការណ៍នេះទេ។', // TODO: team check
  demoExample:'ទីកន្លែងគំរូ', // TODO: team check
  repPrivacy:'យើងរក្សាទុកទីកន្លែង ពេលវេលា និងអ្វីដែលអ្នកបានឃើញ។', // TODO: team check
  repFinding:'កំពុងរកទីកន្លែងរបស់អ្នក…', // TODO: team check
  repLimit:'មានរបាយការណ៍ច្រើនពេកពីទូរសព្ទ ឬបណ្ដាញនេះ។ សូមសាកល្បងម្ដងទៀតក្នុង ១០ នាទី។', // TODO: team check
  repNoPlace:'យើងរកទីកន្លែងរបស់អ្នកមិនឃើញទេ។ សូមបើកទីតាំង ហើយសាកល្បងម្ដងទៀត។', // TODO: team check
  reportBtn:'រាយការណ៍ទឹកលិច', // TODO: team check
  pinTitle:'តើនៅកន្លែងណា?', // TODO: team check
  pinBody:'សូមរំកិល ឬចុចលើផែនទី រហូតដល់ម្ជុលនៅលើផ្លូវ។', // TODO: team check
  pinUse:'ផ្ញើរបាយការណ៍នៅទីនេះ', // TODO: team check
  liveTitle:(riders: number,what: 'water' | 'blocked' | 'both',min: number)=>`អ្នកជិះ ${riders} នាក់បានរាយការណ៍ថា${{water:'មានទឹក',blocked:'ផ្លូវត្រូវបិទ',both:'មានទឹក ឬផ្លូវត្រូវបិទ'}[what]} ${min} នាទីមុន`, // TODO: team check
  liveDepth:(depth: string)=>`របាយការណ៍ជ្រៅបំផុត៖ ${depth}`, // TODO: team check
  liveMixed:'អ្នកជិះខ្លះនិយាយថាផ្លូវស្ងួត', // TODO: team check
  liveNotChecked:'ផ្ញើដោយអ្នកជិះ។ Chrok មិនទាន់បានពិនិត្យទេ។', // TODO: team check
  liveNear:'ក្នុងចម្ងាយ ៥០០ ម៉ែត្រពីអ្នក។', // TODO: team check
  liveFailed:'មិនអាចផ្ទុករបាយការណ៍ផ្ទាល់បានទេ', // TODO: team check
  liveNote:'សញ្ញាមូលគឺជារបាយការណ៍ពីអ្នកជិះក្នុង ៣ ម៉ោងចុងក្រោយ។ គ្មានសញ្ញា មិនមែនមានន័យថាផ្លូវស្ងួតទេ។', // TODO: team check
  dataRiders:'របាយការណ៍ពីអ្នកជិះ៖ ផ្ញើដោយអ្នកប្រើ Chrok ក្នុង ៣ ម៉ោងចុងក្រោយ។ Chrok មិនបានពិនិត្យទេ។', // TODO: team check
  repNext:'បន្ទាប់៖ ដាក់ម្ជុល', // TODO: team check
  repSending:'កំពុងផ្ញើ…',repFailed:'របាយការណ៍មិនត្រូវបានរក្សាទុកទេ។ សូមពិនិត្យអ៊ីនធឺណិត ហើយសាកល្បងម្ដងទៀត។',
  repSent:'បានផ្ញើរបាយការណ៍',repThanks:'អរគុណសម្រាប់ជំនួយ!',repBackToMap:'ត្រឡប់ទៅផែនទី',
  repThanksBody:'របាយការណ៍ត្រូវបានរក្សាទុក។ វាជួយអ្នកជិះដទៃ និងជួយ Chrok ឱ្យដឹងថាផ្លូវណាលិចទឹក។', // TODO: team check
  setTutorial:'មេរៀនណែនាំ',setTutorialSub:'របៀបប្រើ CHROK ក្នុង ៣ ជំហាន',tutSkip:'រំលង',tutPrev:'ជំហានមុន',tutNext:'ជំហានបន្ទាប់',tutFinish:'បញ្ចប់',tutStep:(n: number)=>`ជំហានទី ${n} ក្នុង 3`,
  tutSteps:[
    {title:'ដឹងមុនពេលចេញដំណើរ',body:'មើលផ្លូវដែលមានគេរាយការណ៍ថាលិចទឹក។'}, // TODO: team check
    {title:'ជួយសហគមន៍របស់អ្នក',body:'រាយការណ៍ផ្លូវលិចពីកន្លែងមានសុវត្ថិភាព ដើម្បីឱ្យអ្នកដទៃចៀសវាង។'},
    {title:'ប្រៀបធៀបផ្លូវរបស់អ្នក',body:'មើលពេលវេលា និងចម្ងាយនៃផ្លូវនីមួយៗ។'}, // TODO: team check
  ]};
