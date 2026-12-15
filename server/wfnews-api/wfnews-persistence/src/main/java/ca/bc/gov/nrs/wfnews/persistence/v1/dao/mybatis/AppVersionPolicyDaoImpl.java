package ca.bc.gov.nrs.wfnews.persistence.v1.dao.mybatis;

import java.io.Serial;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;

import ca.bc.gov.nrs.common.persistence.dao.DaoException;
import ca.bc.gov.nrs.wfnews.persistence.v1.dao.AppVersionPolicyDao;
import ca.bc.gov.nrs.wfnews.persistence.v1.dao.BaseDao;
import ca.bc.gov.nrs.wfnews.persistence.v1.dao.mybatis.mapper.AppVersionPolicyMapper;
import ca.bc.gov.nrs.wfnews.persistence.v1.dto.AppVersionPolicyDto;

public class AppVersionPolicyDaoImpl extends BaseDao implements AppVersionPolicyDao {
	@Serial
	private static final long serialVersionUID = 1L;
	private static final Logger logger = LoggerFactory.getLogger(AppVersionPolicyDaoImpl.class);

	@Autowired
	private AppVersionPolicyMapper appVersionPolicyMapper;

	public void setAppVersionPolicyMapper(AppVersionPolicyMapper appVersionPolicyMapper) {
		this.appVersionPolicyMapper = appVersionPolicyMapper;
	}

	@Override
	public List<AppVersionPolicyDto> selectAll() throws DaoException {
		logger.debug("<selectAll");
		List<AppVersionPolicyDto> results = null;
		try {
			results = this.appVersionPolicyMapper.selectAll();
		} catch (RuntimeException e) {
			handleException(e);
		}
		logger.debug(">selectAll");
		return results;
	}

	@Override
	public AppVersionPolicyDto fetch(String platform) throws DaoException {
		logger.debug("<fetch " + platform);
		AppVersionPolicyDto result = null;
		try {
			Map<String, Object> parameters = new HashMap<>();
			parameters.put("platform", platform);
			result = this.appVersionPolicyMapper.fetch(parameters);
		} catch (RuntimeException e) {
			handleException(e);
		}
		logger.debug(">fetch " + result);
		return result;
	}

	@Override
	public void insert(AppVersionPolicyDto dto) throws DaoException {
		logger.debug("<insert");
		try {
			Map<String, Object> parameters = new HashMap<>();
			parameters.put("dto", dto);
			int count = this.appVersionPolicyMapper.insert(parameters);
			if (count == 0) {
				throw new DaoException("Record not inserted: " + count);
			}
		} catch (RuntimeException e) {
			handleException(e);
		}
		logger.debug(">insert");
	}

	@Override
	public void update(AppVersionPolicyDto dto) throws DaoException {
		logger.debug("<update");
		try {
			Map<String, Object> parameters = new HashMap<>();
			parameters.put("dto", dto);
			int count = this.appVersionPolicyMapper.update(parameters);
			if (count == 0) {
				throw new DaoException("Record not updated: " + count);
			}
		} catch (RuntimeException e) {
			handleException(e);
		}
		logger.debug(">update");
	}
}
